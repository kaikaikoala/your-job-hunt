package com.jobhunt

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.anyCollection
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.times
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.`when`
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

class ApplicationQueryServiceTest {

    private val repo = mock(ApplicationRepository::class.java)
    private val stageRepo = mock(ApplicationStageRepository::class.java)
    private val service = ApplicationQueryService(repo, stageRepo)

    private val userId = UUID.fromString("00000000-0000-0000-0000-000000000099")

    private fun app(n: Int) = JobApplication(
        appId = UUID.fromString("00000000-0000-0000-0000-00000000000$n"),
        userId = userId,
        company = "Company $n",
        role = "Role $n",
    )

    private fun stage(appId: UUID, name: String, date: LocalDate?, createdAt: Instant) = ApplicationStage(
        appId = appId,
        stage = name,
        stageDate = date,
        createdAt = createdAt,
    )

    @Test
    fun `empty user returns empty list without querying stages`() {
        `when`(repo.findAllByUserIdAndHuntId(userId, huntA)).thenReturn(emptyList())

        val result = service.applicationsWithStages(userId, huntA)

        assertTrue(result.isEmpty())
        verifyNoInteractions(stageRepo)
    }

    @Test
    fun `latest stage prefers newest stageDate and puts null stageDate last`() {
        val a = app(1)
        val t = Instant.parse("2026-01-01T00:00:00Z")
        val stages = listOf(
            stage(a.appId, "Applied", LocalDate.parse("2026-01-01"), t),
            stage(a.appId, "Undated", null, t.plusSeconds(3600)),
            stage(a.appId, "Interview", LocalDate.parse("2026-02-01"), t.plusSeconds(60)),
        )
        `when`(repo.findAllByUserIdAndHuntId(userId, huntA)).thenReturn(listOf(a))
        `when`(stageRepo.findAllByAppIdIn(listOf(a.appId))).thenReturn(stages)

        val result = service.applicationsWithStages(userId, huntA)

        assertEquals(1, result.size)
        assertEquals("Interview", result[0].latestStage?.stage)
        assertEquals("2026-02-01", result[0].latestStage?.stageDate)
        assertEquals(3, result[0].stages.size)
    }

    @Test
    fun `latest stage is undated one when all stages are undated`() {
        val a = app(1)
        val t = Instant.parse("2026-01-01T00:00:00Z")
        `when`(repo.findAllByUserIdAndHuntId(userId, huntA)).thenReturn(listOf(a))
        `when`(stageRepo.findAllByAppIdIn(listOf(a.appId))).thenReturn(
            listOf(stage(a.appId, "Older", null, t), stage(a.appId, "Newer", null, t.plusSeconds(1)))
        )

        val result = service.applicationsWithStages(userId, huntA)

        assertEquals("Newer", result[0].latestStage?.stage)
        assertNull(result[0].latestStage?.stageDate)
    }

    @Test
    fun `same stageDate tie-breaks on newest createdAt`() {
        val a = app(1)
        val date = LocalDate.parse("2026-03-01")
        val t = Instant.parse("2026-03-01T00:00:00Z")
        `when`(repo.findAllByUserIdAndHuntId(userId, huntA)).thenReturn(listOf(a))
        `when`(stageRepo.findAllByAppIdIn(listOf(a.appId))).thenReturn(
            listOf(
                stage(a.appId, "First", date, t),
                stage(a.appId, "Second", date, t.plusSeconds(10)),
                stage(a.appId, "Middle", date, t.plusSeconds(5)),
            )
        )

        val result = service.applicationsWithStages(userId, huntA)

        assertEquals("Second", result[0].latestStage?.stage)
    }

    @Test
    fun `several apps load stages in exactly one query and group by app`() {
        val a1 = app(1)
        val a2 = app(2)
        val a3 = app(3)
        val t = Instant.parse("2026-01-01T00:00:00Z")
        `when`(repo.findAllByUserIdAndHuntId(userId, huntA)).thenReturn(listOf(a1, a2, a3))
        `when`(stageRepo.findAllByAppIdIn(listOf(a1.appId, a2.appId, a3.appId))).thenReturn(
            listOf(
                stage(a1.appId, "Applied", LocalDate.parse("2026-01-01"), t),
                stage(a2.appId, "Applied", LocalDate.parse("2026-01-02"), t),
                stage(a1.appId, "Offer", LocalDate.parse("2026-01-05"), t),
            )
        )

        val result = service.applicationsWithStages(userId, huntA)

        verify(stageRepo, times(1)).findAllByAppIdIn(anyCollection())
        assertEquals(listOf(a1.appId.toString(), a2.appId.toString(), a3.appId.toString()), result.map { it.appId })
        assertEquals("Offer", result[0].latestStage?.stage)
        assertEquals(2, result[0].stages.size)
        assertEquals("Applied", result[1].latestStage?.stage)
        assertEquals(1, result[1].stages.size)
        assertNull(result[2].latestStage)
        assertTrue(result[2].stages.isEmpty())
    }

    @Test
    fun `huntId scopes the query to that hunt and fills huntId`() {
        val huntId = UUID.fromString("00000000-0000-0000-0000-0000000000c1")
        val a = JobApplication(
            appId = UUID.fromString("00000000-0000-0000-0000-000000000001"),
            userId = userId,
            company = "Company 1",
            role = "Role 1",
            huntId = huntId,
        )
        `when`(repo.findAllByUserIdAndHuntId(userId, huntId)).thenReturn(listOf(a))
        `when`(stageRepo.findAllByAppIdIn(listOf(a.appId))).thenReturn(emptyList())

        val result = service.applicationsWithStages(userId, huntId)

        verify(repo, never()).findAllByUserId(userId)
        assertEquals(1, result.size)
        assertEquals(huntId.toString(), result[0].huntId)
    }

    // ── stageCountsByHunt ────────────────────────────────────────────────────

    private val huntA = UUID.fromString("00000000-0000-0000-0000-0000000000a1")
    private val huntB = UUID.fromString("00000000-0000-0000-0000-0000000000b1")

    private fun appInHunt(n: Int, huntId: UUID?) = JobApplication(
        appId = UUID.fromString("00000000-0000-0000-0000-00000000000$n"),
        userId = userId,
        company = "Company $n",
        role = "Role $n",
        huntId = huntId,
    )

    @Test
    fun `stage counts with no hunted apps returns empty map without querying stages`() {
        `when`(repo.findAllByUserId(userId)).thenReturn(listOf(appInHunt(1, null)))

        val result = service.stageCountsByHunt(userId)

        assertTrue(result.isEmpty())
        verifyNoInteractions(stageRepo)
    }

    @Test
    fun `three interview rows count as inProgress 3`() {
        val a = appInHunt(1, huntA)
        val t = Instant.parse("2026-01-01T00:00:00Z")
        `when`(repo.findAllByUserId(userId)).thenReturn(listOf(a))
        `when`(stageRepo.findAllByAppIdIn(listOf(a.appId))).thenReturn(
            listOf(
                stage(a.appId, "Applied", LocalDate.parse("2026-01-01"), t),
                stage(a.appId, "Interview", LocalDate.parse("2026-01-02"), t),
                stage(a.appId, "Interview", LocalDate.parse("2026-01-03"), t),
                stage(a.appId, "Interview", LocalDate.parse("2026-01-04"), t),
            )
        )

        val counts = service.stageCountsByHunt(userId).getValue(huntA)

        assertEquals(StageCountsResponse(applied = 1, inProgress = 3), counts)
    }

    @Test
    fun `latest stage Rejected counts one rejected application and is not in progress`() {
        val a = appInHunt(1, huntA)
        val t = Instant.parse("2026-01-01T00:00:00Z")
        `when`(repo.findAllByUserId(userId)).thenReturn(listOf(a))
        `when`(stageRepo.findAllByAppIdIn(listOf(a.appId))).thenReturn(
            listOf(
                stage(a.appId, "Applied", LocalDate.parse("2026-01-01"), t),
                stage(a.appId, "Phone screen", LocalDate.parse("2026-01-02"), t),
                stage(a.appId, "Rejected", LocalDate.parse("2026-01-03"), t),
            )
        )

        val counts = service.stageCountsByHunt(userId).getValue(huntA)

        assertEquals(StageCountsResponse(applied = 1, inProgress = 1, rejected = 1), counts)
    }

    @Test
    fun `terminal row that is not the latest stage does not count as terminal`() {
        val a = appInHunt(1, huntA)
        val t = Instant.parse("2026-01-01T00:00:00Z")
        `when`(repo.findAllByUserId(userId)).thenReturn(listOf(a))
        `when`(stageRepo.findAllByAppIdIn(listOf(a.appId))).thenReturn(
            listOf(
                stage(a.appId, "Rejected", LocalDate.parse("2026-01-01"), t),
                stage(a.appId, "Offer", LocalDate.parse("2026-01-05"), t),
            )
        )

        val counts = service.stageCountsByHunt(userId).getValue(huntA)

        assertEquals(StageCountsResponse(offer = 1), counts)
    }

    @Test
    fun `free-text stages count as in progress`() {
        val a = appInHunt(1, huntA)
        val t = Instant.parse("2026-01-01T00:00:00Z")
        `when`(repo.findAllByUserId(userId)).thenReturn(listOf(a))
        `when`(stageRepo.findAllByAppIdIn(listOf(a.appId))).thenReturn(
            listOf(
                stage(a.appId, "Other: chat", LocalDate.parse("2026-01-01"), t),
                stage(a.appId, "Other: coffee", LocalDate.parse("2026-01-02"), t),
            )
        )

        val counts = service.stageCountsByHunt(userId).getValue(huntA)

        assertEquals(StageCountsResponse(inProgress = 2), counts)
    }

    @Test
    fun `counts group by hunt in one stage query and skip apps without a hunt`() {
        val a1 = appInHunt(1, huntA)
        val a2 = appInHunt(2, huntB)
        val a3 = appInHunt(3, null)
        val a4 = appInHunt(4, huntB)
        val t = Instant.parse("2026-01-01T00:00:00Z")
        `when`(repo.findAllByUserId(userId)).thenReturn(listOf(a1, a2, a3, a4))
        `when`(stageRepo.findAllByAppIdIn(listOf(a1.appId, a2.appId, a4.appId))).thenReturn(
            listOf(
                stage(a1.appId, "Applied", LocalDate.parse("2026-01-01"), t),
                stage(a2.appId, "Applied", LocalDate.parse("2026-01-01"), t),
                stage(a2.appId, "Ghosted", LocalDate.parse("2026-02-01"), t),
                stage(a4.appId, "Offer", LocalDate.parse("2026-01-01"), t),
                stage(a4.appId, "Accepted", LocalDate.parse("2026-01-02"), t),
            )
        )

        val result = service.stageCountsByHunt(userId)

        verify(stageRepo, times(1)).findAllByAppIdIn(anyCollection())
        assertEquals(setOf(huntA, huntB), result.keys)
        assertEquals(StageCountsResponse(applied = 1), result[huntA])
        assertEquals(StageCountsResponse(applied = 1, offer = 1, ghosted = 1, accepted = 1), result[huntB])
    }
}
