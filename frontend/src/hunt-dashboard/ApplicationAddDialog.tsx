import { useRef, useState } from 'react';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  TextField,
} from '@mui/material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createApplication, type CreateApplicationInput } from '../api/applications';
import { invalidateApplicationData } from '../api/queryKeys';
import NetworkContactAutocomplete, { type NetworkAutocompleteHandle } from './NetworkContactAutocomplete';
import axios from 'axios';

interface Props {
  open: boolean;
  onClose: () => void;
  huntId?: string;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

export default function ApplicationAddDialog({ open, onClose, huntId }: Props) {
  const qc = useQueryClient();
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [jobPostingUrl, setJobPostingUrl] = useState('');
  const [salaryRange, setSalaryRange] = useState('');
  const [stageDate, setStageDate] = useState(todayIso);
  const [duplicateError, setDuplicateError] = useState(false);
  const [noHuntError, setNoHuntError] = useState(false);
  const referrerRef = useRef<NetworkAutocompleteHandle>(null);

  const mutation = useMutation({
    mutationFn: (input: CreateApplicationInput) => createApplication(input),
    onSuccess: () => {
      invalidateApplicationData(qc);
      handleClose();
    },
    onError: (err) => {
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        setDuplicateError(true);
      } else if (axios.isAxiosError(err) && err.response?.status === 400) {
        setNoHuntError(true);
      }
    },
  });

  const handleClose = () => {
    setCompany('');
    setRole('');
    setJobPostingUrl('');
    setSalaryRange('');
    setStageDate(todayIso());
    referrerRef.current?.reset();
    setDuplicateError(false);
    setNoHuntError(false);
    mutation.reset();
    onClose();
  };

  const handleSubmit = async (initialStage: 'Applied' | 'Referred') => {
    setDuplicateError(false);
    setNoHuntError(false);

    const finalReferrerId = await referrerRef.current?.resolveReferrerId();

    mutation.mutate({
      company: company.trim(),
      role: role.trim(),
      jobPostingUrl: jobPostingUrl.trim() || undefined,
      salaryRange: salaryRange.trim() || undefined,
      initialStage,
      stageDate,
      referrerId: finalReferrerId,
      ...(huntId ? { huntId } : {}),
    });
  };

  const canSubmit = company.trim() !== '' && role.trim() !== '' && !mutation.isPending;

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm">
      <DialogTitle>
        New Application
        <IconButton
          onClick={handleClose}
          disabled={mutation.isPending}
          sx={{ position: 'absolute', right: 8, top: 8 }}
        >
          <span className="material-symbols-outlined" style={{ fontSize: 20 }}>close</span>
        </IconButton>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {duplicateError && (
            <Alert severity="error">An application with this URL already exists.</Alert>
          )}
          {noHuntError && (
            <Alert severity="error">Start a hunt before adding applications.</Alert>
          )}
          <TextField
            label="Company"
            required
            fullWidth
            value={company}
            onChange={(e) => setCompany(e.target.value)}
          />
          <TextField
            label="Role"
            required
            fullWidth
            value={role}
            onChange={(e) => setRole(e.target.value)}
          />
          <TextField
            label="Job Posting URL"
            fullWidth
            value={jobPostingUrl}
            onChange={(e) => {
              setJobPostingUrl(e.target.value);
              setDuplicateError(false);
            }}
          />
          <TextField
            label="Salary Range"
            fullWidth
            value={salaryRange}
            onChange={(e) => setSalaryRange(e.target.value)}
          />
          <NetworkContactAutocomplete ref={referrerRef} enabled={open} />
          <TextField
            label="Date"
            type="date"
            fullWidth
            value={stageDate}
            onChange={(e) => setStageDate(e.target.value)}
            InputLabelProps={{ shrink: true }}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button
          variant="contained"
          onClick={() => handleSubmit('Referred')}
          disabled={!canSubmit}
        >
          {mutation.isPending ? 'Adding…' : 'Referred'}
        </Button>
        <Button
          variant="contained"
          onClick={() => handleSubmit('Applied')}
          disabled={!canSubmit}
        >
          {mutation.isPending ? 'Adding…' : 'Applied'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
