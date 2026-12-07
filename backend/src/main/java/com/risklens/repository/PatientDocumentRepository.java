package com.risklens.repository;

import com.risklens.model.PatientDocument;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface PatientDocumentRepository extends JpaRepository<PatientDocument, Long> {
    List<PatientDocument> findByPatientCodeIgnoreCaseOrderByUploadedAtDesc(String patientCode);
}
