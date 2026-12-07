package com.risklens.repository;

import com.risklens.model.AppNotification;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface AppNotificationRepository extends JpaRepository<AppNotification, Long> {
    List<AppNotification> findTop40ByOrderByCreatedAtDesc();
    long countByDeliveryStatus(String deliveryStatus);
}
