import { useNavigate } from "react-router-dom";
import { Box, Button, Paper, Typography } from "@mui/material";
import type { HuntSummary } from "../api/hunts";
import { formatHuntInterval } from "./huntFormat";
import {
  onSurface,
  onSurfaceVariant,
  primarySubtle,
  primaryFixed,
  primary,
  onPrimaryFixedVariant,
  success,
  successDark,
  borderSubtle,
} from "../colors";

const MIN_BAR_PCT = 8;

function barWidthPct(count: number, applied: number): number {
  if (applied === 0) return MIN_BAR_PCT;
  return Math.max(MIN_BAR_PCT, (count / applied) * 100);
}

interface FunnelRowProps {
  label: string;
  count: number;
  widthPct: number;
  barColor: string;
  gradientColor: string;
  countColor: string;
}

function FunnelRow({ label, count, widthPct, barColor, gradientColor, countColor }: FunnelRowProps) {
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
      <Box sx={{ width: 120, flexShrink: 0 }}>
        <Typography sx={{ fontFamily: "Manrope, sans-serif", fontWeight: 900, fontSize: 24, color: countColor, lineHeight: 1 }}>
          {count}
        </Typography>
        <Typography sx={{ fontSize: 10, fontWeight: 700, color: onSurfaceVariant, letterSpacing: "0.12em", textTransform: "uppercase", mt: 0.5 }}>
          {label}
        </Typography>
      </Box>
      <Box sx={{ flex: 1 }}>
        <Box
          sx={{
            width: `${widthPct}%`,
            height: 36,
            bgcolor: barColor,
            borderRadius: 1.5,
            position: "relative",
            overflow: "hidden",
          }}
        >
          <Box sx={{ position: "absolute", inset: 0, background: `linear-gradient(to right, ${gradientColor}33, transparent)` }} />
        </Box>
      </Box>
    </Box>
  );
}

const TERMINAL_LABELS = [
  { key: "rejected", label: "Rejected" },
  { key: "ghosted", label: "Ghosted" },
  { key: "declined", label: "Declined" },
  { key: "accepted", label: "Accepted" },
] as const;

export default function ApplicationPipelineCard({ hunt }: { hunt: HuntSummary }) {
  const navigate = useNavigate();
  const { applied, inProgress, offer } = hunt.stageCounts;

  const terminalParts = TERMINAL_LABELS
    .filter(({ key }) => hunt.stageCounts[key] > 0)
    .map(({ key, label }) => `${label} ${hunt.stageCounts[key]}`);

  return (
    <Paper
      elevation={0}
      sx={{
        p: { xs: 3, md: 4 },
        borderRadius: 3,
        border: `1px solid ${borderSubtle}`,
        position: "relative",
        overflow: "hidden",
        height: "100%",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <Box sx={{ mb: 4 }}>
        <Typography sx={{ fontFamily: "Manrope, sans-serif", fontWeight: 700, fontSize: 18, color: onSurface }}>
          {hunt.name}
        </Typography>
        <Typography sx={{ fontSize: 13, color: onSurfaceVariant, mt: 0.5 }}>
          {formatHuntInterval(hunt.startDate, hunt.endDate)}
        </Typography>
      </Box>

      {/* Funnel: top-down */}
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, zIndex: 1 }}>
        <FunnelRow
          label="Applied"
          count={applied}
          widthPct={applied === 0 ? MIN_BAR_PCT : 100}
          barColor={primarySubtle}
          gradientColor={primary}
          countColor={primary}
        />
        <FunnelRow
          label="In progress"
          count={inProgress}
          widthPct={barWidthPct(inProgress, applied)}
          barColor={primaryFixed}
          gradientColor={primary}
          countColor={onPrimaryFixedVariant}
        />
        <FunnelRow
          label="Offers"
          count={offer}
          widthPct={barWidthPct(offer, applied)}
          barColor={`${success}26`}
          gradientColor={success}
          countColor={successDark}
        />
      </Box>

      {terminalParts.length > 0 && (
        <Typography sx={{ fontSize: 12, color: onSurfaceVariant, mt: 3, zIndex: 1 }}>
          {terminalParts.join(" · ")}
        </Typography>
      )}

      <Box sx={{ flex: 1 }} />

      <Button
        variant="text"
        fullWidth
        onClick={() => navigate(`/application-pipeline/${hunt.huntId}`)}
        sx={{ mt: 3, zIndex: 1 }}
      >
        See all
      </Button>

      {/* Decorative blur orb */}
      <Box sx={{ position: "absolute", right: -80, bottom: -80, width: 256, height: 256, bgcolor: `${primary}08`, borderRadius: "50%", filter: "blur(48px)", pointerEvents: "none" }} />
    </Paper>
  );
}
