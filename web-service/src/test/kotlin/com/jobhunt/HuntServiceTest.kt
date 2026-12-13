package com.jobhunt

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.mockito.ArgumentCaptor
import org.mockito.ArgumentMatchers.any
import org.mockito.ArgumentMatchers.anyCollection
import org.mockito.ArgumentMatchers.anyIterable
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.`when`
import org.springframework.http.HttpStatus
import org.springframework.web.server.ResponseStatusException
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

class HuntServiceTest {

    private val huntRepo = mock(HuntRepository::class.java)
    private val appRepo = mock(ApplicationRepository::class.java)
    private val stageRepo = mock(ApplicationStageRepository::class.java)
    private val service = HuntService(huntRepo, appRepo, stageRepo)

    private val userId = UUID.fromString("00000000-0000-0000-0000-000000000099")
    private val huntId = UUID.fromString("00000000-0000-0000-0000-000000000001")
    private val huntCreatedAt = Instant.parse("2026-01-01T00:00:00Z")

    private fun hunt(status: String = Hunt.ACTIVE, start: LocalDate = LocalDate.parse("2026-01-01")) = Hunt(
        huntId = huntId,
        userId = userId,
        name = "Hunt",
        description = "desc",
        startDate = start,
        endDate = if (status == Hunt.COMPLETE) start else null,
        status = status,
        createdAt = huntCreatedAt,
    )

    private fun app(n: Int) = JobApplication(
        appId = UUID.fromString("00000000-0000-0000-0000-00000000001$n"),
        userId = userId,
        company = "Company $n",
        role = "Role $n",
        huntId = huntId,
    )

    private fun stage(app: JobApplication, name: String, date: String) = ApplicationStage(
        appId = app.appId,
        stage = name,
        stageDate = LocalDate.parse(date),
        createdAt = Instant.parse("${date}T00:00:00Z"),
    )

    @BeforeEach
    fun setup() {
        `when`(huntRepo.save(any(Hunt::class.java))).thenAnswer { it.arguments[0] }
    }

    private fun givenHunt(h: Hunt, apps: List<JobApplication>, stages: List<ApplicationStage>) {
        `when`(huntRepo.findByHuntIdAndUserId(huntId, userId)).thenReturn(h)
        `when`(appRepo.findAllByUserIdAndHuntId(userId, huntId)).thenReturn(apps)
        `when`(stageRepo.findAllByAppIdIn(apps.map { it.appId })).thenReturn(stages)
    }

    @Suppress("UNCHECKED_CAST")
    private fun insertedStages(): List<ApplicationStage> {
        val captor = ArgumentCaptor.forClass(Iterable::class.java) as ArgumentCaptor<Iterable<ApplicationStage>>
        verify(stageRepo).saveAll(captor.capture())
        return captor.value.toList()
    }

    private fun savedHunt(): Hunt {
        val captor = ArgumentCaptor.forClass(Hunt::class.java)
        verify(huntRepo).save(captor.capture())
        return captor.value
    }

    @Test
    fun `closes open applications Offer to Declined, Interview and no-stage to Ghosted, terminal untouched`() {
        val offer = app(1)
        val interview = app(2)
        val noStages = app(3)
        val rejected = app(4)
        val accepted = app(5)
        givenHunt(
            hunt(),
            listOf(offer, interview, noStages, rejected, accepted),
            listOf(
                stage(offer, "Applied", "2026-02-01"),
                stage(offer, "Offer", "2026-03-01"),
                stage(interview, "Applied", "2026-02-01"),
                stage(interview, "Interview", "2026-02-15"),
                stage(rejected, "Applied", "2026-02-01"),
                stage(rejected, "Rejected", "2026-02-20"),
                stage(accepted, "Offer", "2026-03-01"),
                stage(accepted, "Accepted", "2026-03-05"),
            ),
        )

        service.completeHunt(userId, huntId, null)

        val today = LocalDate.now()
        val inserted = insertedStages()
        assertEquals(
            mapOf(offer.appId to "Declined", interview.appId to "Ghosted", noStages.appId to "Ghosted"),
            inserted.associate { it.appId to it.stage },
        )
        inserted.forEach { assertEquals(today, it.stageDate) }
        verify(stageRepo, never()).delete(any(ApplicationStage::class.java))
        verify(stageRepo, never()).save(any(ApplicationStage::class.java))
    }

    @Test
    fun `marks hunt complete with endDate today, copying the other fields`() {
        givenHunt(hunt(), emptyList(), emptyList())

        val response = service.completeHunt(userId, huntId, null)

        val saved = savedHunt()
        val today = LocalDate.now()
        assertEquals(huntId, saved.huntId)
        assertEquals(userId, saved.userId)
        assertEquals("Hunt", saved.name)
        assertEquals("desc", saved.description)
        assertEquals(LocalDate.parse("2026-01-01"), saved.startDate)
        assertEquals(today, saved.endDate)
        assertEquals(Hunt.COMPLETE, saved.status)
        assertEquals(huntCreatedAt, saved.createdAt)
        assertEquals("complete", response.status)
        assertEquals(today.toString(), response.endDate)
        verify(stageRepo, never()).findAllByAppIdIn(anyCollection())
        verify(stageRepo, never()).saveAll(anyIterable<ApplicationStage>())
    }

    @Test
    fun `future startDate sets endDate to startDate`() {
        val future = LocalDate.now().plusDays(30)
        givenHunt(hunt(start = future), emptyList(), emptyList())

        val response = service.completeHunt(userId, huntId, null)

        assertEquals(future, savedHunt().endDate)
        assertEquals(future.toString(), response.endDate)
    }

    @Test
    fun `acceptedAppId gets Accepted and no Declined, other offers are Declined`() {
        val chosen = app(1)
        val otherOffer = app(2)
        givenHunt(
            hunt(),
            listOf(chosen, otherOffer),
            listOf(stage(chosen, "Offer", "2026-03-01"), stage(otherOffer, "Offer", "2026-03-02")),
        )

        service.completeHunt(userId, huntId, chosen.appId)

        val inserted = insertedStages()
        assertEquals(
            listOf(chosen.appId to "Accepted", otherOffer.appId to "Declined"),
            inserted.map { it.appId to it.stage },
        )
        inserted.forEach { assertEquals(LocalDate.now(), it.stageDate) }
    }

    @Test
    fun `acceptedAppId whose latest stage is not Offer returns 400`() {
        val interview = app(1)
        givenHunt(hunt(), listOf(interview), listOf(stage(interview, "Interview", "2026-03-01")))

        val ex = assertThrows(ResponseStatusException::class.java) {
            service.completeHunt(userId, huntId, interview.appId)
        }

        assertEquals(HttpStatus.BAD_REQUEST, ex.statusCode)
        verify(stageRepo, never()).saveAll(anyIterable<ApplicationStage>())
        verify(huntRepo, never()).save(any(Hunt::class.java))
    }

    @Test
    fun `acceptedAppId not in this hunt returns 400`() {
        val offer = app(1)
        givenHunt(hunt(), listOf(offer), listOf(stage(offer, "Offer", "2026-03-01")))

        val ex = assertThrows(ResponseStatusException::class.java) {
            service.completeHunt(userId, huntId, UUID.fromString("00000000-0000-0000-0000-000000000077"))
        }

        assertEquals(HttpStatus.BAD_REQUEST, ex.statusCode)
        verify(huntRepo, never()).save(any(Hunt::class.java))
    }

    @Test
    fun `already complete hunt returns 409`() {
        `when`(huntRepo.findByHuntIdAndUserId(huntId, userId)).thenReturn(hunt(status = Hunt.COMPLETE))

        val ex = assertThrows(ResponseStatusException::class.java) {
            service.completeHunt(userId, huntId, null)
        }

        assertEquals(HttpStatus.CONFLICT, ex.statusCode)
        verifyNoInteractions(appRepo, stageRepo)
        verify(huntRepo, never()).save(any(Hunt::class.java))
    }

    @Test
    fun `hunt that is not the user's returns 404`() {
        `when`(huntRepo.findByHuntIdAndUserId(huntId, userId)).thenReturn(null)

        val ex = assertThrows(ResponseStatusException::class.java) {
            service.completeHunt(userId, huntId, null)
        }

        assertEquals(HttpStatus.NOT_FOUND, ex.statusCode)
        verifyNoInteractions(appRepo, stageRepo)
    }
}
