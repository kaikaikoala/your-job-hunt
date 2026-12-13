import { useState } from 'react';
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
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { createHunt, type CreateHuntInput } from '../api/hunts';
import { invalidateApplicationData } from '../api/queryKeys';

interface Props {
  open: boolean;
  onClose: () => void;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

const defaultHuntName = () => {
  const today = new Date();
  const month = today.toLocaleString('en-US', { month: 'short' });
  return `${month} ${today.getFullYear()} Hunt`;
};

const GENERIC_ERROR = "Couldn't create the hunt. Check the name and start date.";

function errorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const message = err.response?.data?.message;
    if (typeof message === 'string' && message.trim() !== '') return message;
  }
  return GENERIC_ERROR;
}

export default function HuntAddDialog({ open, onClose }: Props) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState(defaultHuntName);
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState(todayIso);

  const mutation = useMutation({
    mutationFn: (input: CreateHuntInput) => createHunt(input),
    onSuccess: (hunt) => {
      invalidateApplicationData(qc);
      handleClose();
      navigate(`/application-pipeline/${hunt.huntId}`);
    },
  });

  const handleClose = () => {
    setName(defaultHuntName());
    setDescription('');
    setStartDate(todayIso());
    mutation.reset();
    onClose();
  };

  const handleSubmit = () => {
    mutation.mutate({
      name: name.trim(),
      description: description.trim() || undefined,
      startDate,
    });
  };

  const canSubmit = name.trim() !== '' && !mutation.isPending;

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm">
      <DialogTitle>
        New Hunt
        <IconButton
          aria-label="close"
          onClick={handleClose}
          disabled={mutation.isPending}
          sx={{ position: 'absolute', right: 8, top: 8 }}
        >
          <span className="material-symbols-outlined" style={{ fontSize: 20 }}>close</span>
        </IconButton>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {mutation.isError && <Alert severity="error">{errorMessage(mutation.error)}</Alert>}
          <TextField
            label="Name"
            required
            fullWidth
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <TextField
            label="Description"
            fullWidth
            multiline
            minRows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <TextField
            label="Start date"
            type="date"
            fullWidth
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            InputLabelProps={{ shrink: true }}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button variant="contained" onClick={handleSubmit} disabled={!canSubmit}>
          {mutation.isPending ? 'Creating…' : 'Create'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
