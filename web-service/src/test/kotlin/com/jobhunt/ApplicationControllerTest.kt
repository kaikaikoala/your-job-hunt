package com.jobhunt

import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseToken
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.mockito.ArgumentCaptor
import org.mockito.ArgumentMatchers.any
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest
import org.springframework.boot.test.mock.mockito.MockBean
import org.springframework.context.annotation.Import
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.patch
import org.springframework.test.web.servlet.post
import java.time.LocalDate
import java.util.UUID

@WebMvcTest(ApplicationController::class)
@Import(SecurityConfig::class, FirebaseTokenFilter::class)
class ApplicationControllerTest {

    @Autowired
    lateinit var mvc: MockMvc

    @MockBean
    lateinit var firebaseAuth: FirebaseAuth

    @MockBean
    lateinit var userService: UserService

    @MockBean
    lateinit var repo: ApplicationRepository

    @MockBean
    lateinit var stageRepo: ApplicationStageRepository

    @MockBean
    lateinit var actionItemRepo: ActionItemRepository

    @MockBean
    lateinit var applicationQueryService: ApplicationQueryService

    @MockBean
    lateinit var huntRepo: HuntRepository

    private val testFirebaseUid = "test-uid"
    private val testUserId = UUID.fromString("00000000-0000-0000-0000-000000000099")
    private val validToken = "valid-token"
    private val activeHuntId = UUID.fromString("00000000-0000-0000-0000-000000000077")

    private fun stubActiveHunt() {
        val hunt = Hunt(
            huntId = activeHuntId,
            userId = testUserId,
            name = "My first hunt",
            startDate = LocalDate.parse("2026-01-01"),
            status = Hunt.ACTIVE,
        )
        `when`(huntRepo.findFirstByUserIdAndStatusOrderByStartDateDescCreatedAtDesc(testUserId, Hunt.ACTIVE))
            .thenReturn(hunt)
    }

    @BeforeEach
    fun setupAuth() {
        val mockToken = mock(FirebaseToken::class.java)
        `when`(mockToken.uid).thenReturn(testFirebaseUid)
        `when`(firebaseAuth.verifyIdToken(validToken)).thenReturn(mockToken)
        val testUser = User(userId = testUserId, firebaseUid = testFirebaseUid)
        `when`(userService.findOrCreate(testFirebaseUid)).thenReturn(testUser)
    }

    // ── POST /applications ───────────────────────────────────────────────────

    @Test
    fun `POST applications without auth returns 401`() {
        mvc.post("/applications") {
            contentType = MediaType.APPLICATION_JSON
            content = """{"company":"Stripe","role":"Engineer"}"""
        }.andExpect {
            status { isUnauthorized() }
        }
    }

    @Test
    fun `POST applications with valid token creates application`() {
        val savedApp = JobApplication(
            appId = UUID.fromString("00000000-0000-0000-0000-000000000002"),
            userId = testUserId,
            company = "Stripe",
            role = "Engineer",
        )
        stubActiveHunt()
        `when`(repo.save(org.mockito.ArgumentMatchers.any(JobApplication::class.java))).thenReturn(savedApp)

        mvc.post("/applications") {
            header("Authorization", "Bearer $validToken")
            contentType = MediaType.APPLICATION_JSON
            content = """{"company":"Stripe","role":"Engineer"}"""
        }.andExpect {
            status { isCreated() }
            jsonPath("$.appId") { value("00000000-0000-0000-0000-000000000002") }
            jsonPath("$.company") { value("Stripe") }
            jsonPath("$.role") { value("Engineer") }
        }
    }

    @Test
    fun `POST applications with duplicate URL returns 409`() {
        stubActiveHunt()
        `when`(repo.save(org.mockito.ArgumentMatchers.any(JobApplication::class.java)))
            .thenThrow(DataIntegrityViolationException("duplicate key"))

        mvc.post("/applications") {
            header("Authorization", "Bearer $validToken")
            contentType = MediaType.APPLICATION_JSON
            content = """{"company":"Stripe","role":"Engineer","jobPostingUrl":"https://stripe.com/jobs/1"}"""
        }.andExpect {
            status { isConflict() }
        }
    }

    @Test
    fun `POST applications saves entity with active hunt id`() {
        stubActiveHunt()
        `when`(repo.save(any(JobApplication::class.java))).thenAnswer { it.arguments[0] }

        mvc.post("/applications") {
            header("Authorization", "Bearer $validToken")
            contentType = MediaType.APPLICATION_JSON
            content = """{"company":"Stripe","role":"Engineer"}"""
        }.andExpect {
            status { isCreated() }
        }

        val captor = ArgumentCaptor.forClass(JobApplication::class.java)
        verify(repo).save(captor.capture())
        assertEquals(activeHuntId, captor.value.huntId)
        assertEquals(testUserId, captor.value.userId)
    }

    @Test
    fun `POST applications with no active hunt returns 400`() {
        `when`(huntRepo.findFirstByUserIdAndStatusOrderByStartDateDescCreatedAtDesc(testUserId, Hunt.ACTIVE))
            .thenReturn(null)

        mvc.post("/applications") {
            header("Authorization", "Bearer $validToken")
            contentType = MediaType.APPLICATION_JSON
            content = """{"company":"Stripe","role":"Engineer"}"""
        }.andExpect {
            status { isBadRequest() }
        }

        verify(repo, never()).save(any(JobApplication::class.java))
    }

    @Test
    fun `POST applications with valid huntId uses that hunt and skips the active-hunt fallback`() {
        val chosenHuntId = UUID.fromString("00000000-0000-0000-0000-000000000066")
        val completeHunt = Hunt(
            huntId = chosenHuntId,
            userId = testUserId,
            name = "Old hunt",
            startDate = LocalDate.parse("2025-01-01"),
            endDate = LocalDate.parse("2025-06-01"),
            status = Hunt.COMPLETE,
        )
        `when`(huntRepo.findByHuntIdAndUserId(chosenHuntId, testUserId)).thenReturn(completeHunt)
        `when`(repo.save(any(JobApplication::class.java))).thenAnswer { it.arguments[0] }

        mvc.post("/applications") {
            header("Authorization", "Bearer $validToken")
            contentType = MediaType.APPLICATION_JSON
            content = """{"company":"Stripe","role":"Engineer","huntId":"$chosenHuntId"}"""
        }.andExpect {
            status { isCreated() }
            jsonPath("$.huntId") { value(chosenHuntId.toString()) }
        }

        val captor = ArgumentCaptor.forClass(JobApplication::class.java)
        verify(repo).save(captor.capture())
        assertEquals(chosenHuntId, captor.value.huntId)
        verify(huntRepo, never()).findFirstByUserIdAndStatusOrderByStartDateDescCreatedAtDesc(testUserId, Hunt.ACTIVE)
    }

    @Test
    fun `POST applications with unknown huntId returns 400`() {
        val otherHuntId = UUID.fromString("00000000-0000-0000-0000-000000000055")
        `when`(huntRepo.findByHuntIdAndUserId(otherHuntId, testUserId)).thenReturn(null)
        stubActiveHunt()

        mvc.post("/applications") {
            header("Authorization", "Bearer $validToken")
            contentType = MediaType.APPLICATION_JSON
            content = """{"company":"Stripe","role":"Engineer","huntId":"$otherHuntId"}"""
        }.andExpect {
            status { isBadRequest() }
        }

        verify(repo, never()).save(any(JobApplication::class.java))
    }

    @Test
    fun `POST applications with unparseable huntId returns 400`() {
        stubActiveHunt()

        mvc.post("/applications") {
            header("Authorization", "Bearer $validToken")
            contentType = MediaType.APPLICATION_JSON
            content = """{"company":"Stripe","role":"Engineer","huntId":"not-a-uuid"}"""
        }.andExpect {
            status { isBadRequest() }
        }

        verify(repo, never()).save(any(JobApplication::class.java))
    }

    // ── PATCH /applications/{id} ─────────────────────────────────────────────

    @Test
    fun `PATCH applications preserves huntId`() {
        val appId = UUID.fromString("00000000-0000-0000-0000-000000000003")
        val existing = JobApplication(
            appId = appId,
            userId = testUserId,
            company = "Stripe",
            role = "Engineer",
            huntId = activeHuntId,
        )
        `when`(repo.findByAppIdAndUserId(appId, testUserId)).thenReturn(existing)
        `when`(repo.save(any(JobApplication::class.java))).thenAnswer { it.arguments[0] }

        mvc.patch("/applications/$appId") {
            header("Authorization", "Bearer $validToken")
            contentType = MediaType.APPLICATION_JSON
            content = """{"role":"Staff Engineer"}"""
        }.andExpect {
            status { isOk() }
            jsonPath("$.role") { value("Staff Engineer") }
        }

        val captor = ArgumentCaptor.forClass(JobApplication::class.java)
        verify(repo).save(captor.capture())
        assertEquals(activeHuntId, captor.value.huntId)
        assertEquals("Staff Engineer", captor.value.role)
    }

    // ── GET /applications ────────────────────────────────────────────────────

    @Test
    fun `GET applications without auth returns 401`() {
        mvc.get("/applications").andExpect {
            status { isUnauthorized() }
        }
    }

    @Test
    fun `GET applications with valid token returns empty list`() {
        `when`(repo.findAllByUserId(testUserId)).thenReturn(emptyList())

        mvc.get("/applications") {
            header("Authorization", "Bearer $validToken")
        }.andExpect {
            status { isOk() }
            jsonPath("$") { isArray() }
            jsonPath("$.length()") { value(0) }
        }
    }

    @Test
    fun `GET applications with valid token returns list of applications`() {
        val app = JobApplication(
            appId = UUID.fromString("00000000-0000-0000-0000-000000000001"),
            userId = testUserId,
            company = "Stripe",
            role = "Staff Engineer",
            jobPostingUrl = "https://stripe.com/jobs/1",
            salaryRange = "200k-250k",
        )
        `when`(repo.findAllByUserId(testUserId)).thenReturn(listOf(app))

        mvc.get("/applications") {
            header("Authorization", "Bearer $validToken")
        }.andExpect {
            status { isOk() }
            jsonPath("$[0].company") { value("Stripe") }
            jsonPath("$[0].role") { value("Staff Engineer") }
            jsonPath("$[0].appId") { value("00000000-0000-0000-0000-000000000001") }
        }
    }

    // ── GET /applications/dashboard ──────────────────────────────────────────

    @Test
    fun `GET applications dashboard without auth returns 401`() {
        mvc.get("/applications/dashboard").andExpect {
            status { isUnauthorized() }
        }
    }

    @Test
    fun `GET applications dashboard returns service result as JSON`() {
        val appId = "00000000-0000-0000-0000-000000000001"
        val referrerId = "00000000-0000-0000-0000-000000000005"
        val stageId = "00000000-0000-0000-0000-000000000010"
        `when`(applicationQueryService.applicationsWithStages(testUserId)).thenReturn(
            listOf(
                ApplicationWithStagesResponse(
                    appId = appId,
                    company = "Stripe",
                    role = "Staff Engineer",
                    jobPostingUrl = "https://stripe.com/jobs/1",
                    salaryRange = "200k-250k",
                    referrerId = referrerId,
                    huntId = null,
                    latestStage = LatestStageResponse(stage = "Applied", stageDate = "2026-01-01", result = null),
                    stages = listOf(
                        StageResponse(
                            appStageId = stageId,
                            appId = appId,
                            stage = "Applied",
                            stageDate = "2026-01-01",
                            result = null,
                            createdAt = "2026-01-01T00:00:00Z",
                        )
                    ),
                )
            )
        )

        mvc.get("/applications/dashboard") {
            header("Authorization", "Bearer $validToken")
        }.andExpect {
            status { isOk() }
            jsonPath("$.applications.length()") { value(1) }
            jsonPath("$.applications[0].appId") { value(appId) }
            jsonPath("$.applications[0].company") { value("Stripe") }
            jsonPath("$.applications[0].role") { value("Staff Engineer") }
            jsonPath("$.applications[0].jobPostingUrl") { value("https://stripe.com/jobs/1") }
            jsonPath("$.applications[0].salaryRange") { value("200k-250k") }
            jsonPath("$.applications[0].referrerId") { value(referrerId) }
            jsonPath("$.applications[0].latestStage.stage") { value("Applied") }
            jsonPath("$.applications[0].latestStage.stageDate") { value("2026-01-01") }
            jsonPath("$.applications[0].stages.length()") { value(1) }
            jsonPath("$.applications[0].stages[0].appStageId") { value(stageId) }
            jsonPath("$.applications[0].stages[0].appId") { value(appId) }
            jsonPath("$.applications[0].stages[0].stage") { value("Applied") }
            jsonPath("$.applications[0].stages[0].stageDate") { value("2026-01-01") }
            jsonPath("$.applications[0].stages[0].createdAt") { value("2026-01-01T00:00:00Z") }
        }
    }
}
