package com.risklens.repository;

import com.risklens.model.AssignmentHistory;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface AssignmentHistoryRepository extends JpaRepository<AssignmentHistory, Long> {
    List<AssignmentHistory> findTop50ByOrderByCreatedAtDesc();
    List<AssignmentHistory> findByPatientCodeIgnoreCaseOrderByCreatedAtDesc(String patientCode);
}
