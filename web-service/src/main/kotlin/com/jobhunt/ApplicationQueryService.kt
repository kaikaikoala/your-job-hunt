package com.jobhunt

import org.springframework.stereotype.Service
import java.util.UUID

// Kotlin's compareBy orders nulls first, so descending puts a null stageDate last.
private val latestStageOrder: Comparator<ApplicationStage> =
    compareByDescending<ApplicationStage> { it.stageDate }.thenByDescending { it.createdAt }

/**
 * Latest stage: `stageDate` descending with nulls last, then `createdAt` descending.
 * Matches `ApplicationStageRepository.findLatestByAppId`.
 */
internal fun latestStageOf(stages: List<ApplicationStage>): ApplicationStage? =
    stages.minWithOrNull(latestStageOrder)

@Service
class ApplicationQueryService(
    private val repo: ApplicationRepository,
    private val stageRepo: ApplicationStageRepository,
) {

    fun applicationsWithStages(userId: UUID): List<ApplicationWithStagesResponse> {
        val apps = repo.findAllByUserId(userId)
        if (apps.isEmpty()) return emptyList()

        val stagesByAppId = stageRepo.findAllByAppIdIn(apps.map { it.appId }).groupBy { it.appId }

        return apps.map { app ->
            val stages = stagesByAppId[app.appId].orEmpty()
            ApplicationWithStagesResponse(
                appId = app.appId.toString(),
                company = app.company,
                role = app.role,
                jobPostingUrl = app.jobPostingUrl,
                salaryRange = app.salaryRange,
                referrerId = app.referrerId?.toString(),
                latestStage = latestStageOf(stages)?.toLatestStageResponse(),
                stages = stages.map { it.toDashboardStageResponse() },
            )
        }
    }
}
