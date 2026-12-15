package com.risklens.repository;

import com.risklens.model.CareUser;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface CareUserRepository extends JpaRepository<CareUser, Long> {
    List<CareUser> findByRoleOrderByFullNameAsc(String role);
    List<CareUser> findAllByOrderByFullNameAsc();
}
