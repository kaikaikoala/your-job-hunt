import { useState } from "react";
import { Link as RouterLink, useParams } from "react-router-dom";
import axios from "axios";
import { Box, Button, Chip, Typography } from "@mui/material";
import { useApplications } from "./useApplications";
import { isTerminalStage } from "../stages";
import ApplicationAddDialog from "./ApplicationAddDialog";
import HuntEndDialog from "./HuntEndDialog";
import NavBar from "../shared/NavBar";
import Footer from "../shared/Footer";
import ApplicationSankeyGraph, { computeSankeyLinks } from "./ApplicationSankeyGraph";
import ApplicationList from "./ApplicationList";
import EmailSyncButton from "./EmailSyncButton";
import { formatHuntInterval } from "./huntFormat";
import { surface, onSurface, onSurfaceVariant } from "../colors";

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function ApplicationPipelinePage() {
  const { huntId = "" } = useParams<{ huntId: string }>();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [endDialogOpen, setEndDialogOpen] = useState(false);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);

  const { data, isLoading, error } = useApplications(huntId);

  const hunt = data?.hunt;
  const applications = data?.applications;
  const sankeyLinks = computeSankeyLinks(applications ?? []);

  const visibleApps = selectedNode
    ? applications?.filter((app) =>
        app.stages.some((s) => s.stage === selectedNode),
      )
    : applications?.filter((app) => !isTerminalStage(app.latestStage?.stage));

  if (axios.isAxiosError(error) && error.response?.status === 404) {
    return (
      <Box sx={{ minHeight: "100vh", bgcolor: surface }}>
        <NavBar activeLink="application-pipeline" />
        <Box sx={{ textAlign: "center", pt: "96px" }}>
          <Typography variant="h6" sx={{ color: onSurfaceVariant }}>
            Hunt not found
          </Typography>
          <Button component={RouterLink} to="/hunt" sx={{ mt: 2 }}>
            Back to hunts
          </Button>
        </Box>
      </Box>
    );
  }

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: surface }}>
      <NavBar activeLink="application-pipeline" />

      <Box
        component="main"
        sx={{ pt: "64px", px: 4, pb: 4, maxWidth: 1280, mx: "auto" }}
      >
        {/* Header */}
        <Box
          sx={{
            mb: 6,
            display: "flex",
            flexDirection: { xs: "column", md: "row" },
            justifyContent: "space-between",
            alignItems: { md: "flex-end" },
            gap: 3,
          }}
        >
          <Box>
            <Typography
              variant="h4"
              sx={{
                fontFamily: "Manrope, sans-serif",
                fontWeight: 800,
                color: onSurface,
                mb: 1,
              }}
            >
              {hunt?.name}
            </Typography>
            {hunt && (
              <Box
                sx={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: 1.5,
                }}
              >
                <Chip
                  label={hunt.status === "active" ? "Active" : "Complete"}
                  size="small"
                  color={hunt.status === "active" ? "primary" : "default"}
                />
                {hunt.status === "active" && (
                  <Button
                    variant="outlined"
                    size="small"
                    onClick={() => setEndDialogOpen(true)}
                  >
                    End hunt
                  </Button>
                )}
                <Typography sx={{ color: onSurfaceVariant, fontSize: 16 }}>
                  {formatHuntInterval(hunt.startDate, hunt.endDate)}
                </Typography>
                {hunt.description && (
                  <Typography sx={{ color: onSurfaceVariant, fontSize: 16 }}>
                    {hunt.description}
                  </Typography>
                )}
              </Box>
            )}
          </Box>
          <Box sx={{ display: "flex", gap: 2 }}>
            <EmailSyncButton />
            <Button
              variant="contained"
              onClick={() => setDialogOpen(true)}
              sx={{
                fontFamily: "Manrope, sans-serif",
                fontWeight: 700,
                borderRadius: 2,
                px: 3,
                py: 1.5,
              }}
            >
              New Application
            </Button>
          </Box>
        </Box>

        {/* Bento grid */}
        <Box
          sx={{
            mb: 4,
          }}
        >
          {/* Sankey hero — 8 col */}
          <Box sx={{ display: { xs: "none", lg: "block" } }}>
            <ApplicationSankeyGraph
              links={sankeyLinks}
              selectedNode={selectedNode}
              onNodeClick={setSelectedNode}
            />
          </Box>
        </Box>

        <ApplicationList
          isLoading={isLoading}
          visibleApps={visibleApps}
          selectedNode={selectedNode}
        />
      </Box>

      <ApplicationAddDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        huntId={huntId}
      />
      {hunt && (
        <HuntEndDialog
          open={endDialogOpen}
          onClose={() => setEndDialogOpen(false)}
          hunt={hunt}
          applications={applications ?? []}
        />
      )}
      <Footer />
    </Box>
  );
}
