package com.risklens.repository;

import com.risklens.model.PatientCareNote;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface PatientCareNoteRepository extends JpaRepository<PatientCareNote, Long> {
    List<PatientCareNote> findByPatientCodeIgnoreCaseOrderByCreatedAtDesc(String patientCode);
}
