package com.risklens.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "patient_assessments")
public class PatientAssessment {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 120)
    private String patientName;

    @Column(nullable = false, length = 40)
    private String patientCode;

    @Column(nullable = false)
    private Double age;

    @Column(nullable = false, length = 10)
    private String gender;

    @Column(nullable = false)
    private Integer previousVisits;

    @Column(nullable = false)
    private Integer previousInpatients;

    @Column(nullable = false)
    private Integer conditionCount;

    @Column(nullable = false)
    private Integer medicationCount;

    @Column(nullable = false)
    private Integer daysSinceLastVisit;

    @Column(nullable = false)
    private Double riskScore;

    @Column(nullable = false)
    private Double riskProbability;

    @Column(nullable = false)
    private Integer predictedClass;

    @Column(nullable = false, length = 20)
    private String riskLevel;

    @Column(columnDefinition = "TEXT")
    private String riskDriversJson;

    @Column(columnDefinition = "TEXT")
    private String recommendationsJson;

    @Column(columnDefinition = "TEXT")
    private String structuredRecommendationsJson;

    @Column(length = 100)
    private String modelName;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    protected void onCreate() {
        if (this.createdAt == null) {
            this.createdAt = Instant.now();
        }
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public String getPatientName() {
        return patientName;
    }

    public void setPatientName(String patientName) {
        this.patientName = patientName;
    }

    public String getPatientCode() {
        return patientCode;
    }

    public void setPatientCode(String patientCode) {
        this.patientCode = patientCode;
    }

    public Double getAge() {
        return age;
    }

    public void setAge(Double age) {
        this.age = age;
    }

    public String getGender() {
        return gender;
    }

    public void setGender(String gender) {
        this.gender = gender;
    }

    public Integer getPreviousVisits() {
        return previousVisits;
    }

    public void setPreviousVisits(Integer previousVisits) {
        this.previousVisits = previousVisits;
    }

    public Integer getPreviousInpatients() {
        return previousInpatients;
    }

    public void setPreviousInpatients(Integer previousInpatients) {
        this.previousInpatients = previousInpatients;
    }

    public Integer getConditionCount() {
        return conditionCount;
    }

    public void setConditionCount(Integer conditionCount) {
        this.conditionCount = conditionCount;
    }

    public Integer getMedicationCount() {
        return medicationCount;
    }

    public void setMedicationCount(Integer medicationCount) {
        this.medicationCount = medicationCount;
    }

    public Integer getDaysSinceLastVisit() {
        return daysSinceLastVisit;
    }

    public void setDaysSinceLastVisit(Integer daysSinceLastVisit) {
        this.daysSinceLastVisit = daysSinceLastVisit;
    }

    public Double getRiskScore() {
        return riskScore;
    }

    public void setRiskScore(Double riskScore) {
        this.riskScore = riskScore;
    }

    public Double getRiskProbability() {
        return riskProbability;
    }

    public void setRiskProbability(Double riskProbability) {
        this.riskProbability = riskProbability;
    }

    public Integer getPredictedClass() {
        return predictedClass;
    }

    public void setPredictedClass(Integer predictedClass) {
        this.predictedClass = predictedClass;
    }

    public String getRiskLevel() {
        return riskLevel;
    }

    public void setRiskLevel(String riskLevel) {
        this.riskLevel = riskLevel;
    }

    public String getRiskDriversJson() {
        return riskDriversJson;
    }

    public void setRiskDriversJson(String riskDriversJson) {
        this.riskDriversJson = riskDriversJson;
    }

    public String getRecommendationsJson() {
        return recommendationsJson;
    }

    public void setRecommendationsJson(String recommendationsJson) {
        this.recommendationsJson = recommendationsJson;
    }

    public String getStructuredRecommendationsJson() {
        return structuredRecommendationsJson;
    }

    public void setStructuredRecommendationsJson(String structuredRecommendationsJson) {
        this.structuredRecommendationsJson = structuredRecommendationsJson;
    }

    public String getModelName() {
        return modelName;
    }

    public void setModelName(String modelName) {
        this.modelName = modelName;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }
}

