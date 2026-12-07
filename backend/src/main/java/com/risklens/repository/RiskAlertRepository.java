package com.risklens.repository;

import com.risklens.model.RiskAlert;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface RiskAlertRepository extends JpaRepository<RiskAlert, Long> {
    List<RiskAlert> findAllByOrderByTriggeredAtDesc();
    Optional<RiskAlert> findFirstByPatientCodeIgnoreCaseAndAlertTypeAndStatusNotOrderByTriggeredAtDesc(
            String patientCode, String alertType, String excludedStatus
    );
    List<RiskAlert> findByPatientCodeIgnoreCaseAndStatusNot(String patientCode, String excludedStatus);
}
