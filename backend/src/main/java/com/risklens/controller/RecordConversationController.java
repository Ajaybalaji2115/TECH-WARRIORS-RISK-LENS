package com.risklens.controller;

import com.risklens.dto.ConversationHistoryItemDto;
import com.risklens.dto.RecordChatRequest;
import com.risklens.security.CareRbacPolicy;
import com.risklens.security.CareRbacPolicy.CarePermission;
import com.risklens.service.RecordConversationService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/chat")
public class RecordConversationController {

    private final RecordConversationService chatService;

    public RecordConversationController(RecordConversationService chatService) {
        this.chatService = chatService;
    }

    @PostMapping("/ask")
    public Map<String, Object> askQuestion(
            @Valid @RequestBody RecordChatRequest request,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.CHAT_QUERY);
        return chatService.askQuestion(request);
    }

    @GetMapping("/history")
    public List<ConversationHistoryItemDto> getHistory(
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        return chatService.getHistory();
    }

    @DeleteMapping("/history/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteHistoryItem(
            @PathVariable Long id,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.CHAT_HISTORY_MANAGE);
        chatService.deleteHistoryItem(id);
    }

    @DeleteMapping("/history")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void clearHistory(
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.CHAT_HISTORY_MANAGE);
        chatService.clearHistory();
    }

    @PostMapping("/cohort-briefing")
    public Map<String, Object> generateCohortBriefing(
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "ADMIN") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        return chatService.generateCohortBriefing();
    }

    @PostMapping("/platform-help")
    @SuppressWarnings("unchecked")
    public Map<String, Object> askPlatformHelp(
            @RequestBody Map<String, Object> body,
            @RequestHeader(value = "X-User-Role", required = false, defaultValue = "PATIENT") String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.CHAT_QUERY);
        String question = body != null && body.get("question") != null ? String.valueOf(body.get("question")) : "";
        List<Map<String, String>> history = body != null && body.get("history") instanceof List<?> list
                ? (List<Map<String, String>>) list
                : List.of();
        return chatService.askPlatformHelp(question, userRole, history);
    }
}
