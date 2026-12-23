package com.risklens.controller;

import com.risklens.dto.ConversationHistoryItemDto;
import com.risklens.dto.RecordChatRequest;
import com.risklens.model.CareUser;
import com.risklens.security.AuthInterceptor;
import com.risklens.security.CareRbacPolicy;
import com.risklens.security.CareRbacPolicy.CarePermission;
import com.risklens.service.RecordConversationService;
import jakarta.servlet.http.HttpServletRequest;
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

    @GetMapping("/authorized-patients")
    public List<Map<String, Object>> getAuthorizedPatients(
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            HttpServletRequest httpRequest
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.CHAT_QUERY);
        CareUser actor = extractActor(httpRequest);
        return chatService.getAuthorizedPatients(actor);
    }

    @PostMapping("/ask")
    public Map<String, Object> askQuestion(
            @Valid @RequestBody RecordChatRequest request,
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            HttpServletRequest httpRequest
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.CHAT_QUERY);
        CareUser actor = extractActor(httpRequest);
        return chatService.askQuestion(request, actor);
    }

    @GetMapping("/history")
    public List<ConversationHistoryItemDto> getHistory(
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            HttpServletRequest httpRequest
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        CareUser actor = extractActor(httpRequest);
        return chatService.getHistory(actor);
    }

    @DeleteMapping("/history/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteHistoryItem(
            @PathVariable Long id,
            @RequestHeader(value = "X-User-Role", required = false) String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.CHAT_HISTORY_MANAGE);
        chatService.deleteHistoryItem(id);
    }

    @DeleteMapping("/history")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void clearHistory(
            @RequestHeader(value = "X-User-Role", required = false) String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.CHAT_HISTORY_MANAGE);
        chatService.clearHistory();
    }

    @PostMapping("/cohort-briefing")
    public Map<String, Object> generateCohortBriefing(
            @RequestHeader(value = "X-User-Role", required = false) String userRole,
            HttpServletRequest httpRequest
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.VIEW_OVERVIEW);
        CareUser actor = extractActor(httpRequest);
        return chatService.generateCohortBriefing(actor);
    }

    @PostMapping("/platform-help")
    @SuppressWarnings("unchecked")
    public Map<String, Object> askPlatformHelp(
            @RequestBody Map<String, Object> body,
            @RequestHeader(value = "X-User-Role", required = false) String userRole
    ) {
        CareRbacPolicy.requirePermission(userRole, CarePermission.CHAT_QUERY);
        String question = body != null && body.get("question") != null ? String.valueOf(body.get("question")) : "";
        List<Map<String, String>> history = body != null && body.get("history") instanceof List<?> list
                ? (List<Map<String, String>>) list
                : List.of();
        return chatService.askPlatformHelp(question, userRole, history);
    }

    private CareUser extractActor(HttpServletRequest request) {
        Object attr = request.getAttribute(AuthInterceptor.ATTR_USER);
        return attr instanceof CareUser u ? u : null;
    }
}
