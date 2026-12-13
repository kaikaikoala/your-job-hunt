package com.jobhunt

import org.springframework.data.jpa.repository.JpaRepository
import java.util.UUID

interface HuntRepository : JpaRepository<Hunt, UUID> {
    fun findAllByUserId(userId: UUID): List<Hunt>
    fun findByHuntIdAndUserId(huntId: UUID, userId: UUID): Hunt?
    fun findFirstByUserIdAndStatusOrderByStartDateDescCreatedAtDesc(userId: UUID, status: String): Hunt?
}
