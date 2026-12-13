import { Navigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Box, CircularProgress } from "@mui/material";
import { fetchHunts } from "../api/hunts";
import { huntKeys } from "../api/queryKeys";
import { pickDefaultHunt } from "./huntFormat";

export default function PipelineRedirect() {
  const { data: hunts, isPending } = useQuery({ queryKey: huntKeys.all, queryFn: fetchHunts });

  if (isPending) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", pt: "96px" }}>
        <CircularProgress />
      </Box>
    );
  }

  const hunt = pickDefaultHunt(hunts ?? []);
  if (!hunt) {
    return <Navigate replace to="/hunt" />;
  }
  return <Navigate replace to={`/application-pipeline/${hunt.huntId}`} />;
}
