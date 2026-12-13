import { useQuery } from "@tanstack/react-query";
import { fetchDashboard } from "../api/applications";
import { applicationKeys } from "../api/queryKeys";

export function useApplications() {
  return useQuery({ queryKey: applicationKeys.dashboard(), queryFn: fetchDashboard });
}
