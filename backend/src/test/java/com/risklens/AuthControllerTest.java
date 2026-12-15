package com.risklens;

import com.risklens.controller.AuthController;
import com.risklens.model.CareUser;
import com.risklens.repository.CareUserRepository;
import com.risklens.service.AlertsCareTeamService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.Optional;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(AuthController.class)
class AuthControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private CareUserRepository userRepository;

    @MockBean
    private AlertsCareTeamService alertsCareTeamService;

    @Test
    void directoryAndStaffLoginWork() throws Exception {
        CareUser nurse = new CareUser();
        nurse.setId(4L);
        nurse.setFullName("Nurse Divya R");
        nurse.setRole("NURSE");
        nurse.setSpecialty("Chronic Care Monitoring");
        nurse.setEmail("divya.r@risklens.health");

        when(userRepository.findAllByOrderByFullNameAsc()).thenReturn(List.of(nurse));
        when(userRepository.findById(4L)).thenReturn(Optional.of(nurse));

        mockMvc.perform(get("/api/auth/directory"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.googleClientId").value(AuthController.GOOGLE_CLIENT_ID))
                .andExpect(jsonPath("$.users[0].role").value("NURSE"));

        mockMvc.perform(post("/api/auth/staff-login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"userId\":4}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("NURSE"))
                .andExpect(jsonPath("$.authProvider").value("STAFF_DIRECTORY"))
                .andExpect(jsonPath("$.activePermissions.ALERT_RESOLVE").value(false));
    }

    @Test
    void googleSignInRejectsMissingToken() throws Exception {
        mockMvc.perform(post("/api/auth/google")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"idToken\":\"\"}"))
                .andExpect(status().isBadRequest());
    }
}
