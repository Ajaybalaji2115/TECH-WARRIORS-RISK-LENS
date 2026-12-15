package com.risklens.dto;

import java.time.Instant;
import java.util.Map;

public record ConversationHistoryItemDto(
        Long id,
        String queryText,
        String patientCode,
        String patientName,
        String intent,
        String engineSource,
        boolean voiceInput,
        String replyText,
        Map<String, Object> responsePayload,
        Instant createdAt
) {
}
