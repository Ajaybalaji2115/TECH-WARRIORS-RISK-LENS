package com.risklens.repository;

import com.risklens.model.PatientAssessment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface PatientAssessmentRepository extends JpaRepository<PatientAssessment, Long> {

    List<PatientAssessment> findAllByOrderByCreatedAtDesc();

    List<PatientAssessment> findAllByOrderByCreatedAtAsc();

    List<PatientAssessment> findByPatientNameContainingIgnoreCaseOrPatientCodeContainingIgnoreCaseOrderByCreatedAtDesc(
            String patientName, String patientCode
    );

    List<PatientAssessment> findByPatientCodeIgnoreCaseOrderByCreatedAtAsc(String patientCode);

    List<PatientAssessment> findByPatientNameIgnoreCaseOrderByCreatedAtAsc(String patientName);

    Optional<PatientAssessment> findFirstByPatientNameIgnoreCaseOrderByCreatedAtDesc(String patientName);
}
