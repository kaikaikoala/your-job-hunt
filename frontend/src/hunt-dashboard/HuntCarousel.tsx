import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Box, Button, Chip, CircularProgress, Stack, Typography } from "@mui/material";
import { fetchHunts } from "../api/hunts";
import { huntKeys } from "../api/queryKeys";
import ApplicationPipelineCard from "./ApplicationPipelineCard";
import HuntAddDialog from "./HuntAddDialog";
import { onSurface, onSurfaceVariant } from "../colors";

export default function HuntCarousel() {
  const navigate = useNavigate();
  const { data: hunts, isPending } = useQuery({ queryKey: huntKeys.all, queryFn: fetchHunts });
  const [addOpen, setAddOpen] = useState(false);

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
      return (
        <Stack spacing={2} sx={{ alignItems: "flex-start", py: 6 }}>
          <Typography sx={{ color: onSurfaceVariant }}>No hunts yet.</Typography>
          <Button variant="contained" onClick={() => setAddOpen(true)}>
            Start a hunt
          </Button>
        </Stack>
      );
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
        <Stack direction="row" spacing={1}>
          {firstActive && (
            <Chip
              label="Go to active hunt"
              size="small"
              clickable
              onClick={() => navigate(`/application-pipeline/${firstActive.huntId}`)}
              sx={{ fontSize: 11, height: 24 }}
            />
          )}
          <Chip
            label="New hunt"
            size="small"
            clickable
            onClick={() => setAddOpen(true)}
            sx={{ fontSize: 11, height: 24 }}
          />
        </Stack>
      </Box>
      {renderBody()}
      <HuntAddDialog open={addOpen} onClose={() => setAddOpen(false)} />
    </Box>
  );
}
