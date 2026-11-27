package com.risklens.repository;

import com.risklens.model.PatientAssessment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface PatientAssessmentRepository extends JpaRepository<PatientAssessment, Long> {

    List<PatientAssessment> findAllByOrderByCreatedAtDesc();

    List<PatientAssessment> findByPatientNameContainingIgnoreCaseOrPatientCodeContainingIgnoreCaseOrderByCreatedAtDesc(
            String patientName, String patientCode
    );
}

