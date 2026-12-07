package com.risklens.repository;

import com.risklens.model.CareTeamAssignment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface CareTeamAssignmentRepository extends JpaRepository<CareTeamAssignment, Long> {
    List<CareTeamAssignment> findAllByOrderByUpdatedAtDesc();
    Optional<CareTeamAssignment> findByPatientCodeIgnoreCase(String patientCode);
}
