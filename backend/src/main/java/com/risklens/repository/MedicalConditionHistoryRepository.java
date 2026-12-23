package com.risklens.repository;

import com.risklens.model.MedicalConditionHistory;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface MedicalConditionHistoryRepository extends JpaRepository<MedicalConditionHistory, Long> {
    List<MedicalConditionHistory> findByPatientCodeIgnoreCaseOrderByDiagnosisDateAscIdAsc(String patientCode);
    Optional<MedicalConditionHistory> findByConditionCodeIgnoreCase(String conditionCode);
    long countByPatientCodeIgnoreCaseAndStatusIgnoreCase(String patientCode, String status);
}
