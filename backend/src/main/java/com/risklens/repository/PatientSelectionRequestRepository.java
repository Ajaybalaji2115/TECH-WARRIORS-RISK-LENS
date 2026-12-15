package com.risklens.repository;

import com.risklens.model.PatientSelectionRequest;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface PatientSelectionRequestRepository extends JpaRepository<PatientSelectionRequest, Long> {
    List<PatientSelectionRequest> findAllByOrderByCreatedAtDesc();
    List<PatientSelectionRequest> findByPatientCodeIgnoreCaseOrderByCreatedAtDesc(String patientCode);
    List<PatientSelectionRequest> findByProfessionalIdOrderByCreatedAtDesc(Long professionalId);
    List<PatientSelectionRequest> findByProfessionalNameIgnoreCaseOrderByCreatedAtDesc(String professionalName);
    Optional<PatientSelectionRequest> findFirstByPatientCodeIgnoreCaseAndProfessionalIdAndStatusIn(
            String patientCode, Long professionalId, List<String> statuses
    );
}
