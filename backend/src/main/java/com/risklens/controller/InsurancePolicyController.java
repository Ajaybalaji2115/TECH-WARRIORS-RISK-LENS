package com.risklens.controller;

import com.risklens.dto.InsurancePolicyRequest;
import com.risklens.model.CareUser;
import com.risklens.model.PatientInsurancePolicy;
import com.risklens.repository.PatientInsurancePolicyRepository;
import com.risklens.security.AuthInterceptor;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Locale;

@RestController
@RequestMapping("/api")
public class InsurancePolicyController {

    private final PatientInsurancePolicyRepository policyRepository;

    public InsurancePolicyController(PatientInsurancePolicyRepository policyRepository) {
        this.policyRepository = policyRepository;
    }

    private CareUser requireActor(HttpServletRequest request) {
        Object attr = request != null ? request.getAttribute(AuthInterceptor.ATTR_USER) : null;
        if (attr instanceof CareUser user) {
            return user;
        }
        throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication required.");
    }

    private String resolvePatientCode(CareUser actor, String requestedCode) {
        if ("PATIENT".equalsIgnoreCase(actor.getRole())) {
            if (actor.getPatientCode() != null && !actor.getPatientCode().isBlank()) {
                return actor.getPatientCode().trim().toUpperCase(Locale.ROOT);
            }
            if (requestedCode != null && !requestedCode.isBlank()) {
                return requestedCode.trim().toUpperCase(Locale.ROOT);
            }
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Patient code is required.");
        }
        if (requestedCode == null || requestedCode.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Patient code is required.");
        }
        return requestedCode.trim().toUpperCase(Locale.ROOT);
    }

    @GetMapping("/insurance/my")
    public List<PatientInsurancePolicy> getMyInsurancePolicies(HttpServletRequest request) {
        CareUser actor = requireActor(request);
        String code = resolvePatientCode(actor, actor.getPatientCode());
        return policyRepository.findByPatientCodeIgnoreCaseOrderByCreatedAtDesc(code);
    }

    @GetMapping("/patients/{patientCode}/insurance")
    public List<PatientInsurancePolicy> getPatientInsurancePolicies(
            @PathVariable String patientCode,
            HttpServletRequest request
    ) {
        CareUser actor = requireActor(request);
        String normalizedCode = patientCode.trim().toUpperCase(Locale.ROOT);
        if ("PATIENT".equalsIgnoreCase(actor.getRole())) {
            String ownCode = actor.getPatientCode() != null
                    ? actor.getPatientCode().trim().toUpperCase(Locale.ROOT)
                    : "";
            if (!ownCode.equals(normalizedCode)) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You can only view your own insurance policies.");
            }
        }
        return policyRepository.findByPatientCodeIgnoreCaseOrderByCreatedAtDesc(normalizedCode);
    }

    @PostMapping("/insurance")
    @ResponseStatus(HttpStatus.CREATED)
    public PatientInsurancePolicy createInsurancePolicy(
            @Valid @RequestBody InsurancePolicyRequest body,
            HttpServletRequest request
    ) {
        CareUser actor = requireActor(request);
        String code = resolvePatientCode(actor, body.patientCode());
        String patientName = "PATIENT".equalsIgnoreCase(actor.getRole())
                ? actor.getFullName()
                : (body.patientName() != null && !body.patientName().isBlank() ? body.patientName().trim() : code);

        PatientInsurancePolicy policy = new PatientInsurancePolicy();
        policy.setPatientCode(code);
        policy.setPatientName(patientName);
        policy.setProviderName(body.providerName().trim());
        policy.setPolicyNumber(body.policyNumber().trim());
        policy.setPlanName(body.planName() != null ? body.planName().trim() : "");
        policy.setCoverageType(body.coverageType() != null && !body.coverageType().isBlank()
                ? body.coverageType().trim()
                : "Individual");
        policy.setCoverageAmount(body.coverageAmount() != null ? body.coverageAmount().trim() : "");
        policy.setPolicyHolderName(body.policyHolderName() != null && !body.policyHolderName().isBlank()
                ? body.policyHolderName().trim()
                : patientName);
        policy.setValidFrom(body.validFrom() != null ? body.validFrom().trim() : "");
        policy.setValidUntil(body.validUntil() != null ? body.validUntil().trim() : "");
        policy.setTpaOrGroupId(body.tpaOrGroupId() != null ? body.tpaOrGroupId().trim() : "");
        policy.setNotes(body.notes() != null ? body.notes().trim() : "");
        policy.setStatus("ACTIVE");
        return policyRepository.save(policy);
    }

    @DeleteMapping("/insurance/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteInsurancePolicy(@PathVariable Long id, HttpServletRequest request) {
        CareUser actor = requireActor(request);
        PatientInsurancePolicy policy = policyRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Insurance policy not found."));
        if ("PATIENT".equalsIgnoreCase(actor.getRole())) {
            String ownCode = actor.getPatientCode() != null
                    ? actor.getPatientCode().trim().toUpperCase(Locale.ROOT)
                    : "";
            if (!ownCode.equalsIgnoreCase(policy.getPatientCode())) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You can only delete your own insurance policies.");
            }
        } else if (!"ADMIN".equalsIgnoreCase(actor.getRole())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the patient or an Admin can delete an insurance policy.");
        }
        policyRepository.delete(policy);
    }
}
