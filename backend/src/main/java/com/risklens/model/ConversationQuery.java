package com.risklens.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "conversation_queries")
public class ConversationQuery {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 1200)
    private String queryText;

    @Column(length = 40)
    private String patientCode;

    @Column(length = 120)
    private String patientName;

    @Column(length = 60)
    private String intent;

    @Column(length = 120)
    private String engineSource;

    @Column(nullable = false)
    private boolean voiceInput;

    @Column(columnDefinition = "TEXT")
    private String replyText;

    @Column(columnDefinition = "LONGTEXT")
    private String payloadJson;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    protected void onCreate() {
        if (this.createdAt == null) {
            this.createdAt = Instant.now();
        }
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getQueryText() { return queryText; }
    public void setQueryText(String queryText) { this.queryText = queryText; }

    public String getPatientCode() { return patientCode; }
    public void setPatientCode(String patientCode) { this.patientCode = patientCode; }

    public String getPatientName() { return patientName; }
    public void setPatientName(String patientName) { this.patientName = patientName; }

    public String getIntent() { return intent; }
    public void setIntent(String intent) { this.intent = intent; }

    public String getEngineSource() { return engineSource; }
    public void setEngineSource(String engineSource) { this.engineSource = engineSource; }

    public boolean isVoiceInput() { return voiceInput; }
    public void setVoiceInput(boolean voiceInput) { this.voiceInput = voiceInput; }

    public String getReplyText() { return replyText; }
    public void setReplyText(String replyText) { this.replyText = replyText; }

    public String getPayloadJson() { return payloadJson; }
    public void setPayloadJson(String payloadJson) { this.payloadJson = payloadJson; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
