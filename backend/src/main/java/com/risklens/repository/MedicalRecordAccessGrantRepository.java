package com.risklens.repository;

import com.risklens.model.MedicalRecordAccessGrant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface MedicalRecordAccessGrantRepository extends JpaRepository<MedicalRecordAccessGrant, Long> {
    List<MedicalRecordAccessGrant> findByPatientCodeIgnoreCaseOrderByGrantedAtDesc(String patientCode);
    List<MedicalRecordAccessGrant> findAllByOrderByGrantedAtDesc();
    boolean existsByPatientCodeIgnoreCaseAndUserRoleIgnoreCaseAndActiveTrue(String patientCode, String userRole);
}
