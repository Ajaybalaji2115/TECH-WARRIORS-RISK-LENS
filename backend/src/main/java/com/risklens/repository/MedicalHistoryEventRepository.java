package com.risklens.repository;

import com.risklens.model.MedicalHistoryEvent;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface MedicalHistoryEventRepository extends JpaRepository<MedicalHistoryEvent, Long> {
    List<MedicalHistoryEvent> findByPatientCodeIgnoreCaseOrderByEventDateAscIdAsc(String patientCode);
    List<MedicalHistoryEvent> findByPatientCodeIgnoreCaseAndEventYearOrderByEventDateAscIdAsc(String patientCode, Integer eventYear);
}
