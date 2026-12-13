import { useQuery } from "@tanstack/react-query";
import { fetchHuntApplications } from "../api/hunts";
import { applicationKeys } from "../api/queryKeys";

export function useApplications(huntId: string) {
  return useQuery({
    queryKey: applicationKeys.hunt(huntId),
    queryFn: () => fetchHuntApplications(huntId),
    enabled: !!huntId,
  });
}
