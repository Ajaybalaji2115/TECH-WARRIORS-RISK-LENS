package com.risklens.repository;

import com.risklens.model.PatientInsurancePolicy;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface PatientInsurancePolicyRepository extends JpaRepository<PatientInsurancePolicy, Long> {
    List<PatientInsurancePolicy> findByPatientCodeIgnoreCaseOrderByCreatedAtDesc(String patientCode);
}
