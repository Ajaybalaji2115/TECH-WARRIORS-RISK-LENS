package com.risklens.config;

import com.risklens.model.CareUser;
import com.risklens.repository.CareUserRepository;
import com.risklens.security.AuthInterceptor;
import com.risklens.security.AuthInterceptor.AuthenticatedHeaderRequestWrapper;
import com.risklens.security.CareRbacPolicy;
import com.risklens.security.JwtTokenService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.io.IOException;
import java.util.Map;
import java.util.Optional;

@Configuration
public class WebSecurityConfig implements WebMvcConfigurer {

    private final AuthInterceptor authInterceptor;

    public WebSecurityConfig(AuthInterceptor authInterceptor) {
        this.authInterceptor = authInterceptor;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(authInterceptor).addPathPatterns("/api/**");
    }

    /**
     * Rewrites X-User-* headers on incoming /api/** requests from the verified JWT user so
     * controllers cannot be tricked by spoofed client headers.
     */
    @Bean
    @Order(Ordered.HIGHEST_PRECEDENCE + 10)
    public OncePerRequestFilter jwtHeaderBindingFilter(
            JwtTokenService jwtTokenService,
            CareUserRepository userRepository
    ) {
        return new OncePerRequestFilter() {
            @Override
            protected void doFilterInternal(
                    HttpServletRequest request,
                    HttpServletResponse response,
                    FilterChain filterChain
            ) throws ServletException, IOException {
                String path = request.getRequestURI();
                if (path != null && path.startsWith("/api/") && !"OPTIONS".equalsIgnoreCase(request.getMethod())) {
                    String authHeader = request.getHeader("Authorization");
                    if (authHeader != null && authHeader.startsWith("Bearer ")) {
                        Map<String, Object> claims = jwtTokenService.verifyAndParse(authHeader.substring(7).trim());
                        if (claims != null) {
                            try {
                                Long userId = Long.parseLong(String.valueOf(claims.get("sub")));
                                Optional<CareUser> opt = userRepository.findById(userId);
                                if (opt.isPresent()) {
                                    CareUser user = opt.get();
                                    if ("ACTIVE".equalsIgnoreCase(user.getStatus())) {
                                        CareRbacPolicy.CareRole.fromHeader(user.getRole());
                                        request.setAttribute(AuthInterceptor.ATTR_USER, user);
                                        filterChain.doFilter(new AuthenticatedHeaderRequestWrapper(request, user), response);
                                        return;
                                    }
                                }
                            } catch (Exception ignored) {
                                // AuthInterceptor will reject invalid/unsupported roles cleanly
                            }
                        }
                    }
                }
                filterChain.doFilter(request, response);
            }
        };
    }
}
