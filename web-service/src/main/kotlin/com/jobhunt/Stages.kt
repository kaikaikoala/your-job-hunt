package com.jobhunt

/**
 * Stage strings with business meaning. Stage values are free text, so "in progress"
 * is defined by exclusion: not [APPLIED], not [OFFER] and not in [TERMINAL].
 * Duplicated in `frontend/src/stages.ts` (accepted tech debt).
 */
object Stages {
    const val APPLIED = "Applied"
    const val OFFER = "Offer"
    const val REJECTED = "Rejected"
    const val GHOSTED = "Ghosted"
    const val DECLINED = "Declined"
    const val ACCEPTED = "Accepted"
    val TERMINAL = setOf(REJECTED, GHOSTED, DECLINED, ACCEPTED)
}
