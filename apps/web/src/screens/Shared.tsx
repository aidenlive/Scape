import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ROLE_LABELS, type Member } from '@aidenlive/scape-core';
import { Page } from '../App';
import { Empty } from '../components/ui';
import { ProjectCard } from '../components/library';
import { Icon } from '../components/Icon';
import { store, useSession, useStore } from '../lib/store';
import { api } from '../lib/api';
import { pull } from '../lib/sync';
import { toast, errorMessage } from '../lib/toast';

export function SharedScreen() {
  const me = useSession().user!;
  const projects = useStore(() => [...store.table('projects').values()].filter((p) => !p.deletedAt && p.ownerId !== me.id).sort((a, b) => b.updatedAt - a.updatedAt));
  const pending = useStore(() => [...store.table('members').values()].filter((m) => m.userId === me.id && m.status === 'pending' && !m.deletedAt).length);
  const navigate = useNavigate();
  return (
    <Page title="Shared with me" eyebrow="Projects collaborators invited you to" actions={pending > 0 && <button className="btn btn-primary" onClick={() => navigate('/invites')}><Icon name="inbox" size={18} />{pending} invitation{pending > 1 ? 's' : ''}</button>}>
      {!projects.length ? <Empty icon="users" title="Nothing shared yet" body="When someone invites you to a project, it appears here and syncs to every device — including offline downloads." /> :
        <div className="grid">{projects.map((p) => <ProjectCard key={p.id} project={p} />)}</div>}
    </Page>
  );
}

interface Invite { member: Member; project: { id: string; title: string; artist: string; color: string }; inviterName: string; trackCount: number }

export function InvitesScreen() {
  const [list, setList] = useState<Invite[] | null>(null);
  const navigate = useNavigate();
  const load = () => api.get<Invite[]>('/api/invites').then(setList).catch(() => setList([]));
  useEffect(() => { void load(); }, []);
  const respond = async (inv: Invite, accept: boolean) => {
    try {
      await api.post(`/api/members/${inv.member.id}/respond`, { accept });
      await pull(true);
      toast(accept ? `Joined “${inv.project.title}”` : 'Invitation declined', { tone: 'success' });
      if (accept) navigate(`/project/${inv.project.id}`); else void load();
    } catch (e) { toast(errorMessage(e), { tone: 'error' }); }
  };
  return (
    <Page title="Invitations">
      {list === null ? <div className="spinner" /> : !list.length ? <Empty icon="inbox" title="No invitations" body="You’re all caught up." /> : (
        <div className="col gap-3">
          {list.map((inv) => (
            <div key={inv.member.id} className="panel panel-pad row wrap" style={{ gap: 16 }}>
              <div className="art" style={{ width: 64, ['--art-bg' as string]: inv.project.color }} />
              <div className="col grow" style={{ gap: 2, minWidth: 200 }}>
                <span style={{ fontWeight: 600, fontSize: 'var(--fs-4)' }}>{inv.project.title}</span>
                <span className="faint">{inv.inviterName} invited you as {ROLE_LABELS[inv.member.role].label.toLowerCase()} · {inv.trackCount} tracks</span>
              </div>
              <button className="btn btn-ghost" onClick={() => void respond(inv, false)}>Decline</button>
              <button className="btn btn-primary" onClick={() => void respond(inv, true)}>Accept</button>
            </div>
          ))}
        </div>
      )}
    </Page>
  );
}
