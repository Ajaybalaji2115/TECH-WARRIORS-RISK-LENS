package com.risklens.repository;

import com.risklens.model.ConversationQuery;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface ConversationQueryRepository extends JpaRepository<ConversationQuery, Long> {
    List<ConversationQuery> findTop30ByOrderByCreatedAtDesc();
}
