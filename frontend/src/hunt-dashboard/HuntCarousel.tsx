import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Box, Chip, CircularProgress, Typography } from "@mui/material";
import { fetchHunts } from "../api/hunts";
import { huntKeys } from "../api/queryKeys";
import ApplicationPipelineCard from "./ApplicationPipelineCard";
import { onSurface, onSurfaceVariant } from "../colors";

export default function HuntCarousel() {
  const navigate = useNavigate();
  const { data: hunts, isPending } = useQuery({ queryKey: huntKeys.all, queryFn: fetchHunts });

  const firstActive = (hunts ?? []).find((h) => h.status === "active");

  function renderBody() {
    if (isPending) {
      return (
        <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
          <CircularProgress />
        </Box>
      );
    }
    if (!hunts || hunts.length === 0) {
      return <Typography sx={{ color: onSurfaceVariant, py: 6 }}>No hunts yet.</Typography>;
    }
    return (
      <Box
        sx={{
          display: "flex",
          gap: 3,
          overflowX: "auto",
          scrollSnapType: "x mandatory",
        }}
      >
        {hunts.map((hunt) => (
          <Box
            key={hunt.huntId}
            data-testid="hunt-card"
            sx={{ flex: "0 0 min(100%, 520px)", scrollSnapAlign: "start" }}
          >
            <ApplicationPipelineCard hunt={hunt} />
          </Box>
        ))}
      </Box>
    );
  }

  return (
    <Box sx={{ minWidth: 0 }}>
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 2 }}>
        <Typography sx={{ fontFamily: "Manrope, sans-serif", fontWeight: 700, fontSize: 18, color: onSurface }}>
          Your hunts
        </Typography>
        {firstActive && (
          <Chip
            label="Go to active hunt"
            size="small"
            clickable
            onClick={() => navigate(`/application-pipeline/${firstActive.huntId}`)}
            sx={{ fontSize: 11, height: 24 }}
          />
        )}
      </Box>
      {renderBody()}
    </Box>
  );
}
