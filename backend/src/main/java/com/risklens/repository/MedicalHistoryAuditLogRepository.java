package com.risklens.repository;

import com.risklens.model.MedicalHistoryAuditLog;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface MedicalHistoryAuditLogRepository extends JpaRepository<MedicalHistoryAuditLog, Long> {
    List<MedicalHistoryAuditLog> findByPatientCodeIgnoreCaseOrderByOccurredAtDescIdDesc(String patientCode);
    List<MedicalHistoryAuditLog> findTop200ByOrderByOccurredAtDescIdDesc();
}
