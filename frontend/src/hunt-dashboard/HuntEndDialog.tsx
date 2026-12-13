import { useState } from 'react';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  FormLabel,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from '@mui/material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { completeHunt, type Hunt } from '../api/hunts';
import type { ApplicationWithStages } from '../api/applications';
import { invalidateApplicationData } from '../api/queryKeys';
import { isTerminalStage } from '../stages';

interface Props {
  open: boolean;
  onClose: () => void;
  hunt: Hunt;
  applications: ApplicationWithStages[];
  variant?: 'confirm' | 'congrats';
}

const NONE_ACCEPTED = 'none';
const GENERIC_ERROR = "Couldn't end the hunt. Please try again.";

function errorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const message = err.response?.data?.message;
    if (typeof message === 'string' && message.trim() !== '') return message;
  }
  return GENERIC_ERROR;
}

export default function HuntEndDialog({
  open,
  onClose,
  hunt,
  applications,
  variant = 'confirm',
}: Props) {
  const qc = useQueryClient();
  const [choice, setChoice] = useState<string | null>(null);

  const offerApps = applications.filter((app) => app.latestStage?.stage === 'Offer');
  const hasAccepted = applications.some((app) => app.latestStage?.stage === 'Accepted');
  const showOfferChoice = variant === 'confirm' && offerApps.length > 0 && !hasAccepted;

  const acceptedAppId = showOfferChoice && choice && choice !== NONE_ACCEPTED ? choice : undefined;
  const ghostedCount = applications.filter((app) => {
    const stage = app.latestStage?.stage;
    return !isTerminalStage(stage) && stage !== 'Offer';
  }).length;
  const declinedCount = offerApps.filter((app) => app.appId !== acceptedAppId).length;

  const mutation = useMutation({
    mutationFn: () => completeHunt(hunt.huntId, acceptedAppId),
    onSuccess: () => {
      invalidateApplicationData(qc);
      handleClose();
    },
  });

  const handleClose = () => {
    setChoice(null);
    mutation.reset();
    onClose();
  };

  const canSubmit = (!showOfferChoice || choice !== null) && !mutation.isPending;
  const countsText = `Ending this hunt will mark ${ghostedCount} open applications as Ghosted and ${declinedCount} offers as Declined.`;

  return (
    <Dialog
      open={open}
      onClose={mutation.isPending ? undefined : handleClose}
      fullWidth
      maxWidth="sm"
    >
      <DialogTitle>
        {variant === 'congrats' ? 'Congratulations on your offer!' : 'End this hunt?'}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          {mutation.isError && <Alert severity="error">{errorMessage(mutation.error)}</Alert>}
          {variant === 'congrats' && <Typography>Want to wrap up this hunt?</Typography>}
          <Typography>{countsText}</Typography>
          {showOfferChoice && (
            <FormControl>
              <FormLabel id="hunt-end-accepted-label">Which offer did you accept?</FormLabel>
              <RadioGroup
                aria-labelledby="hunt-end-accepted-label"
                value={choice ?? ''}
                onChange={(e) => setChoice(e.target.value)}
              >
                {offerApps.map((app) => (
                  <FormControlLabel
                    key={app.appId}
                    value={app.appId}
                    control={<Radio />}
                    label={`${app.company} — ${app.role}`}
                  />
                ))}
                <FormControlLabel value={NONE_ACCEPTED} control={<Radio />} label="None accepted" />
              </RadioGroup>
            </FormControl>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={handleClose} disabled={mutation.isPending}>
          {variant === 'congrats' ? 'Not yet' : 'Cancel'}
        </Button>
        <Button
          variant="contained"
          color="error"
          onClick={() => mutation.mutate()}
          disabled={!canSubmit}
        >
          {mutation.isPending ? 'Ending…' : 'End hunt'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
