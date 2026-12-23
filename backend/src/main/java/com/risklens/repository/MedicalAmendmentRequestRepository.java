package com.risklens.repository;

import com.risklens.model.MedicalAmendmentRequest;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface MedicalAmendmentRequestRepository extends JpaRepository<MedicalAmendmentRequest, Long> {
    List<MedicalAmendmentRequest> findByPatientCodeIgnoreCaseOrderByCreatedAtDesc(String patientCode);
    List<MedicalAmendmentRequest> findAllByOrderByCreatedAtDesc();
}
