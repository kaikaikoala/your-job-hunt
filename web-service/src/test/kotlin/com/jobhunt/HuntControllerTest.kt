package com.jobhunt

import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseToken
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.`when`
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest
import org.springframework.boot.test.mock.mockito.MockBean
import org.springframework.context.annotation.Import
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

@WebMvcTest(HuntController::class)
@Import(SecurityConfig::class, FirebaseTokenFilter::class)
class HuntControllerTest {

    @Autowired
    lateinit var mvc: MockMvc

    @MockBean
    lateinit var firebaseAuth: FirebaseAuth

    @MockBean
    lateinit var userService: UserService

    @MockBean
    lateinit var huntRepo: HuntRepository

    @MockBean
    lateinit var applicationQueryService: ApplicationQueryService

    private val testFirebaseUid = "test-uid"
    private val testUserId = UUID.fromString("00000000-0000-0000-0000-000000000099")
    private val validToken = "valid-token"

    @BeforeEach
    fun setupAuth() {
        val mockToken = mock(FirebaseToken::class.java)
        `when`(mockToken.uid).thenReturn(testFirebaseUid)
        `when`(firebaseAuth.verifyIdToken(validToken)).thenReturn(mockToken)
        val testUser = User(userId = testUserId, firebaseUid = testFirebaseUid)
        `when`(userService.findOrCreate(testFirebaseUid)).thenReturn(testUser)
    }

    private fun hunt(
        n: Int,
        status: String,
        start: String,
        end: String? = null,
        createdAt: String = "2026-01-01T00:00:00Z",
    ) = Hunt(
        huntId = UUID.fromString("00000000-0000-0000-0000-00000000000$n"),
        userId = testUserId,
        name = "Hunt $n",
        startDate = LocalDate.parse(start),
        endDate = end?.let { LocalDate.parse(it) },
        status = status,
        createdAt = Instant.parse(createdAt),
    )

    @Test
    fun `GET hunts without auth returns 401`() {
        mvc.get("/hunts").andExpect {
            status { isUnauthorized() }
        }
    }

    @Test
    fun `GET hunts with no hunts returns empty list`() {
        `when`(huntRepo.findAllByUserId(testUserId)).thenReturn(emptyList())

        mvc.get("/hunts") {
            header("Authorization", "Bearer $validToken")
        }.andExpect {
            status { isOk() }
            jsonPath("$.hunts") { isArray() }
            jsonPath("$.hunts.length()") { value(0) }
        }
    }

    @Test
    fun `GET hunts orders active by startDate then complete by endDate with createdAt tie-break`() {
        val olderActive = hunt(1, Hunt.ACTIVE, "2026-01-01")
        val newerActive = hunt(2, Hunt.ACTIVE, "2026-06-01")
        val tiedActiveNewerCreated = hunt(3, Hunt.ACTIVE, "2026-01-01", createdAt = "2026-02-01T00:00:00Z")
        val olderComplete = hunt(4, Hunt.COMPLETE, "2025-01-01", end = "2025-03-01")
        val newerComplete = hunt(5, Hunt.COMPLETE, "2024-01-01", end = "2025-12-01")
        `when`(huntRepo.findAllByUserId(testUserId)).thenReturn(
            listOf(olderComplete, olderActive, newerComplete, tiedActiveNewerCreated, newerActive)
        )
        `when`(applicationQueryService.stageCountsByHunt(testUserId)).thenReturn(emptyMap())

        mvc.get("/hunts") {
            header("Authorization", "Bearer $validToken")
        }.andExpect {
            status { isOk() }
            jsonPath("$.hunts.length()") { value(5) }
            jsonPath("$.hunts[0].huntId") { value(newerActive.huntId.toString()) }
            jsonPath("$.hunts[1].huntId") { value(tiedActiveNewerCreated.huntId.toString()) }
            jsonPath("$.hunts[2].huntId") { value(olderActive.huntId.toString()) }
            jsonPath("$.hunts[3].huntId") { value(newerComplete.huntId.toString()) }
            jsonPath("$.hunts[4].huntId") { value(olderComplete.huntId.toString()) }
        }
    }

    @Test
    fun `GET hunts returns flat hunt fields with counts and zero counts for hunts without apps`() {
        val withApps = hunt(1, Hunt.ACTIVE, "2026-06-01")
        val noApps = hunt(2, Hunt.COMPLETE, "2025-01-01", end = "2025-12-01")
        `when`(huntRepo.findAllByUserId(testUserId)).thenReturn(listOf(withApps, noApps))
        `when`(applicationQueryService.stageCountsByHunt(testUserId)).thenReturn(
            mapOf(withApps.huntId to StageCountsResponse(applied = 4, inProgress = 3, offer = 1, rejected = 2))
        )

        mvc.get("/hunts") {
            header("Authorization", "Bearer $validToken")
        }.andExpect {
            status { isOk() }
            jsonPath("$.hunts[0].huntId") { value(withApps.huntId.toString()) }
            jsonPath("$.hunts[0].name") { value("Hunt 1") }
            jsonPath("$.hunts[0].status") { value("active") }
            jsonPath("$.hunts[0].startDate") { value("2026-06-01") }
            jsonPath("$.hunts[0].endDate") { value(null as Any?) }
            jsonPath("$.hunts[0].stageCounts.applied") { value(4) }
            jsonPath("$.hunts[0].stageCounts.inProgress") { value(3) }
            jsonPath("$.hunts[0].stageCounts.offer") { value(1) }
            jsonPath("$.hunts[0].stageCounts.rejected") { value(2) }
            jsonPath("$.hunts[0].stageCounts.accepted") { value(0) }
            jsonPath("$.hunts[1].status") { value("complete") }
            jsonPath("$.hunts[1].endDate") { value("2025-12-01") }
            jsonPath("$.hunts[1].stageCounts.applied") { value(0) }
            jsonPath("$.hunts[1].stageCounts.inProgress") { value(0) }
            jsonPath("$.hunts[1].stageCounts.ghosted") { value(0) }
            jsonPath("$.hunts[1].stageCounts.declined") { value(0) }
        }
    }

    // ── GET /hunts/{huntId}/applications ─────────────────────────────────────

    @Test
    fun `GET hunt applications without auth returns 401`() {
        mvc.get("/hunts/${UUID.randomUUID()}/applications").andExpect {
            status { isUnauthorized() }
        }
    }

    @Test
    fun `GET hunt applications for another user's hunt returns 404`() {
        val otherHuntId = UUID.fromString("00000000-0000-0000-0000-000000000042")
        `when`(huntRepo.findByHuntIdAndUserId(otherHuntId, testUserId)).thenReturn(null)

        mvc.get("/hunts/$otherHuntId/applications") {
            header("Authorization", "Bearer $validToken")
        }.andExpect {
            status { isNotFound() }
        }
        verifyNoInteractions(applicationQueryService)
    }

    @Test
    fun `GET hunt applications with unparseable id returns 404`() {
        mvc.get("/hunts/not-a-uuid/applications") {
            header("Authorization", "Bearer $validToken")
        }.andExpect {
            status { isNotFound() }
        }
        verifyNoInteractions(huntRepo, applicationQueryService)
    }

    @Test
    fun `GET hunt applications wraps hunt and its applications`() {
        val h = hunt(1, Hunt.COMPLETE, "2025-01-01", end = "2025-12-01")
        val appId = "00000000-0000-0000-0000-000000000011"
        `when`(huntRepo.findByHuntIdAndUserId(h.huntId, testUserId)).thenReturn(h)
        `when`(applicationQueryService.applicationsWithStages(testUserId, h.huntId)).thenReturn(
            listOf(
                ApplicationWithStagesResponse(
                    appId = appId,
                    company = "Stripe",
                    role = "Engineer",
                    jobPostingUrl = null,
                    salaryRange = null,
                    referrerId = null,
                    huntId = h.huntId.toString(),
                    latestStage = LatestStageResponse(stage = "Offer", stageDate = "2025-06-01", result = null),
                    stages = emptyList(),
                )
            )
        )

        mvc.get("/hunts/${h.huntId}/applications") {
            header("Authorization", "Bearer $validToken")
        }.andExpect {
            status { isOk() }
            jsonPath("$.hunt.huntId") { value(h.huntId.toString()) }
            jsonPath("$.hunt.name") { value("Hunt 1") }
            jsonPath("$.hunt.status") { value("complete") }
            jsonPath("$.hunt.startDate") { value("2025-01-01") }
            jsonPath("$.hunt.endDate") { value("2025-12-01") }
            jsonPath("$.hunt.stageCounts") { doesNotExist() }
            jsonPath("$.applications.length()") { value(1) }
            jsonPath("$.applications[0].appId") { value(appId) }
            jsonPath("$.applications[0].huntId") { value(h.huntId.toString()) }
            jsonPath("$.applications[0].latestStage.stage") { value("Offer") }
            jsonPath("$.applications[0].stages") { isArray() }
        }
    }

    @Test
    fun `GET hunt applications returns every application and stage field`() {
        val h = hunt(1, Hunt.ACTIVE, "2026-01-01")
        val appId = "00000000-0000-0000-0000-000000000011"
        val referrerId = "00000000-0000-0000-0000-000000000005"
        val stageId = "00000000-0000-0000-0000-000000000010"
        `when`(huntRepo.findByHuntIdAndUserId(h.huntId, testUserId)).thenReturn(h)
        `when`(applicationQueryService.applicationsWithStages(testUserId, h.huntId)).thenReturn(
            listOf(
                ApplicationWithStagesResponse(
                    appId = appId,
                    company = "Stripe",
                    role = "Staff Engineer",
                    jobPostingUrl = "https://stripe.com/jobs/1",
                    salaryRange = "200k-250k",
                    referrerId = referrerId,
                    huntId = h.huntId.toString(),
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

        mvc.get("/hunts/${h.huntId}/applications") {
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
