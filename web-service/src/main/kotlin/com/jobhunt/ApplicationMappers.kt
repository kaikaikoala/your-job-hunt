package com.jobhunt

internal fun ApplicationStage.toLatestStageResponse() = LatestStageResponse(
    stage = stage,
    stageDate = stageDate?.toString(),
    result = result,
)

internal fun ApplicationStage.toDashboardStageResponse() = StageResponse(
    appStageId = appStageId.toString(),
    appId = appId.toString(),
    stage = stage,
    stageDate = stageDate?.toString(),
    result = result,
    createdAt = createdAt.toString(),
)

internal fun JobApplication.toResponse(latestStage: LatestStageResponse? = null) = ApplicationResponse(
    appId = appId.toString(),
    company = company,
    role = role,
    jobPostingUrl = jobPostingUrl,
    salaryRange = salaryRange,
    referrerId = referrerId?.toString(),
    latestStage = latestStage,
)
