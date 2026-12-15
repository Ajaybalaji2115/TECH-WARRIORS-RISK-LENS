package com.risklens.controller;

import com.risklens.dto.ConversationHistoryItemDto;
import com.risklens.dto.RecordChatRequest;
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
    public Map<String, Object> askQuestion(@Valid @RequestBody RecordChatRequest request) {
        return chatService.askQuestion(request);
    }

    @GetMapping("/history")
    public List<ConversationHistoryItemDto> getHistory() {
        return chatService.getHistory();
    }

    @DeleteMapping("/history/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteHistoryItem(@PathVariable Long id) {
        chatService.deleteHistoryItem(id);
    }

    @DeleteMapping("/history")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void clearHistory() {
        chatService.clearHistory();
    }
}
