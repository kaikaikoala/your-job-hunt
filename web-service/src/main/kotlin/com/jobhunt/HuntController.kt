package com.jobhunt

import org.springframework.http.HttpStatus
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException
import java.time.LocalDate
import java.util.UUID

data class CreateHuntRequest(
    val name: String,
    val description: String? = null,
    val startDate: String,
)

data class CompleteHuntRequest(
    val acceptedAppId: String? = null,
)

data class HuntResponse(
    val huntId: String,
    val name: String,
    val description: String?,
    val status: String,
    val startDate: String,
    val endDate: String?,
)

data class StageCountsResponse(
    val applied: Int = 0,
    val inProgress: Int = 0,
    val offer: Int = 0,
    val rejected: Int = 0,
    val ghosted: Int = 0,
    val declined: Int = 0,
    val accepted: Int = 0,
)

// Flat: every HuntResponse field plus stageCounts (data classes can't extend each other).
data class HuntSummaryResponse(
    val huntId: String,
    val name: String,
    val description: String?,
    val status: String,
    val startDate: String,
    val endDate: String?,
    val stageCounts: StageCountsResponse,
)

data class HuntsResponse(
    val hunts: List<HuntSummaryResponse>,
)

data class HuntApplicationsResponse(
    val hunt: HuntResponse,
    val applications: List<ApplicationWithStagesResponse>,
)

// Active hunts (newest startDate first), then complete hunts (newest endDate first);
// createdAt desc breaks ties in both groups.
internal val huntListOrder: Comparator<Hunt> =
    compareBy<Hunt> { if (it.status == Hunt.ACTIVE) 0 else 1 }
        .thenByDescending { if (it.status == Hunt.ACTIVE) it.startDate else it.endDate }
        .thenByDescending { it.createdAt }

@RestController
@RequestMapping("/hunts")
class HuntController(
    private val huntRepo: HuntRepository,
    private val queryService: ApplicationQueryService,
    private val huntService: HuntService,
) {

    @GetMapping
    @ResponseStatus(HttpStatus.OK)
    fun listHunts(): HuntsResponse {
        val userId = UUID.fromString(SecurityContextHolder.getContext().authentication.name)
        val hunts = huntRepo.findAllByUserId(userId).sortedWith(huntListOrder)
        if (hunts.isEmpty()) return HuntsResponse(emptyList())
        val counts = queryService.stageCountsByHunt(userId)
        return HuntsResponse(
            hunts = hunts.map { hunt ->
                HuntSummaryResponse(
                    huntId = hunt.huntId.toString(),
                    name = hunt.name,
                    description = hunt.description,
                    status = hunt.status,
                    startDate = hunt.startDate.toString(),
                    endDate = hunt.endDate?.toString(),
                    stageCounts = counts[hunt.huntId] ?: StageCountsResponse(),
                )
            },
        )
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun createHunt(@RequestBody request: CreateHuntRequest): HuntResponse {
        val userId = UUID.fromString(SecurityContextHolder.getContext().authentication.name)
        val name = request.name.trim()
        if (name.isEmpty()) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "name must not be blank")
        }
        if (name.length > 255) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "name must be at most 255 characters")
        }
        // LocalDate.parse uses ISO_LOCAL_DATE, so only YYYY-MM-DD is accepted.
        val startDate = runCatching { LocalDate.parse(request.startDate) }.getOrElse {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "startDate must be an ISO date (YYYY-MM-DD)")
        }
        val hunt = huntRepo.save(
            Hunt(
                userId = userId,
                name = name,
                description = request.description?.takeIf { it.isNotBlank() },
                startDate = startDate,
                endDate = null,
                status = Hunt.ACTIVE,
            )
        )
        return hunt.toResponse()
    }

    @GetMapping("/{huntId}/applications")
    @ResponseStatus(HttpStatus.OK)
    fun getHuntApplications(@PathVariable huntId: String): HuntApplicationsResponse {
        val userId = UUID.fromString(SecurityContextHolder.getContext().authentication.name)
        val id = runCatching { UUID.fromString(huntId) }.getOrElse {
            throw ResponseStatusException(HttpStatus.NOT_FOUND)
        }
        val hunt = huntRepo.findByHuntIdAndUserId(id, userId)
            ?: throw ResponseStatusException(HttpStatus.NOT_FOUND)
        return HuntApplicationsResponse(
            hunt = hunt.toResponse(),
            applications = queryService.applicationsWithStages(userId, hunt.huntId),
        )
    }

    @PostMapping("/{huntId}/complete")
    @ResponseStatus(HttpStatus.OK)
    fun completeHunt(
        @PathVariable huntId: String,
        @RequestBody(required = false) request: CompleteHuntRequest?,
    ): HuntResponse {
        val userId = UUID.fromString(SecurityContextHolder.getContext().authentication.name)
        val id = runCatching { UUID.fromString(huntId) }.getOrElse {
            throw ResponseStatusException(HttpStatus.NOT_FOUND)
        }
        val acceptedAppId = request?.acceptedAppId?.let { raw ->
            runCatching { UUID.fromString(raw) }.getOrElse {
                throw ResponseStatusException(HttpStatus.BAD_REQUEST, "acceptedAppId must be a UUID")
            }
        }
        return huntService.completeHunt(userId, id, acceptedAppId)
    }
}
