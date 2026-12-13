package com.jobhunt

import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.server.ResponseStatusException
import java.time.LocalDate
import java.util.UUID

@Service
class HuntService(
    private val huntRepo: HuntRepository,
    private val appRepo: ApplicationRepository,
    private val stageRepo: ApplicationStageRepository,
) {

    /**
     * Completes the user's hunt in one transaction:
     * 1. If [acceptedAppId] is given (one of this hunt's apps, latest stage `Offer`), add an `Accepted` stage.
     * 2. Every other app whose latest stage is missing or non-terminal gets a new stage dated today:
     *    `Declined` if the latest is `Offer`, otherwise `Ghosted`. Existing stage rows are never changed.
     * 3. The hunt becomes `complete` with `endDate = max(today, startDate)`.
     *
     * Throws 404 if the hunt isn't the user's, 409 if it's already complete, and 400 for an invalid [acceptedAppId].
     */
    @Transactional
    fun completeHunt(userId: UUID, huntId: UUID, acceptedAppId: UUID?): HuntResponse {
        val hunt = huntRepo.findByHuntIdAndUserId(huntId, userId)
            ?: throw ResponseStatusException(HttpStatus.NOT_FOUND)
        if (hunt.status == Hunt.COMPLETE) {
            throw ResponseStatusException(HttpStatus.CONFLICT, "hunt is already complete")
        }

        val today = LocalDate.now()
        val apps = appRepo.findAllByUserIdAndHuntId(userId, huntId)
        val stagesByAppId = if (apps.isEmpty()) {
            emptyMap()
        } else {
            stageRepo.findAllByAppIdIn(apps.map { it.appId }).groupBy { it.appId }
        }
        val latestByAppId = apps.associate { it.appId to latestStageOf(stagesByAppId[it.appId].orEmpty())?.stage }

        if (acceptedAppId != null) {
            if (acceptedAppId !in latestByAppId || latestByAppId[acceptedAppId] != Stages.OFFER) {
                throw ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "acceptedAppId must be an application in this hunt with latest stage Offer",
                )
            }
        }

        val newStages = apps.mapNotNull { app ->
            val latest = latestByAppId[app.appId]
            val stage = when {
                app.appId == acceptedAppId -> Stages.ACCEPTED
                latest in Stages.TERMINAL -> return@mapNotNull null
                latest == Stages.OFFER -> Stages.DECLINED
                else -> Stages.GHOSTED
            }
            ApplicationStage(appId = app.appId, stage = stage, stageDate = today)
        }
        if (newStages.isNotEmpty()) stageRepo.saveAll(newStages)

        val completed = huntRepo.save(
            Hunt(
                huntId = hunt.huntId,
                userId = hunt.userId,
                name = hunt.name,
                description = hunt.description,
                startDate = hunt.startDate,
                endDate = maxOf(today, hunt.startDate),
                status = Hunt.COMPLETE,
                createdAt = hunt.createdAt,
            )
        )
        return completed.toResponse()
    }
}
