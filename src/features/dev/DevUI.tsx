/*
  DevUI.tsx: hidden page /dev/ui that shows every base component on one screen.
  Used to review the design system as a whole (task 2) and for screenshots.
*/
import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Cloud,
  Cpu,
  Inbox,
  Lightbulb,
  Send,
  ShieldCheck,
  Trash2,
  WifiOff,
} from 'lucide-react';
import {
  Banner,
  Button,
  Card,
  Chip,
  EmptyState,
  Field,
  Input,
  Modal,
  Progress,
  Tabs,
  TextArea,
  TypingDots,
  WorkBox,
  useToast,
} from '../../ui/components';

export function DevUI() {
  const [tab, setTab] = useState<'packs' | 'report' | 'questions'>('packs');
  const [work, setWork] = useState('3x + 5 = 20\n3x = 20 + 5\n3x = 25');
  const [open, setOpen] = useState(false);
  const toast = useToast();
  return (
    <main className="page">
      <div className="page__head">
        <div>
          <div className="eyebrow">Design system</div>
          <h1 className="display page__title">Kalima components</h1>
        </div>
      </div>

      <div className="devui">
        <Card>
          <h3 className="devui__h">Buttons</h3>
          <div className="row wrap">
            <Button icon={ArrowRight}>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger" icon={Trash2}>
              Delete
            </Button>
            <span data-mode="assignment">
              <Button variant="accent" icon={Lightbulb}>
                Get a hint
              </Button>
            </span>
            <span data-mode="revision">
              <Button variant="accent" icon={BookOpen}>
                Show me on paper
              </Button>
            </span>
            <Button size="sm" variant="secondary">
              Small
            </Button>
            <Button disabled>Disabled</Button>
          </div>
        </Card>

        <Card>
          <h3 className="devui__h">Chips</h3>
          <div className="row wrap">
            <Chip tone="ok" dot>
              On-device tutor ready
            </Chip>
            <Chip icon={Cloud}>Cloud only on this device</Chip>
            <Chip tone="quiet" icon={WifiOff}>
              Offline
            </Chip>
            <Chip tone="sage" icon={ShieldCheck}>
              0 bytes sent to a cloud AI
            </Chip>
            <Chip tone="ember">Draft</Chip>
            <Chip tone="ink">Published</Chip>
            <Chip tone="danger">Possible final answer</Chip>
            <Chip tone="tag">n-isolate</Chip>
            <Chip tone="sage" icon={Cpu}>
              On-device
            </Chip>
          </div>
        </Card>

        <Card>
          <h3 className="devui__h">Banners</h3>
          <div className="stack">
            <Banner kind="assignment" title="Assignment mode" sub="· Hints only" />
            <Banner kind="revision" title="Revision mode" sub="· Explanations and practice" />
            <Banner kind="info" icon={WifiOff}>
              You're offline. The tutor keeps working on this device.
            </Banner>
            <Banner kind="warn">Your teacher requires the on-device tutor. This device can't run it.</Banner>
          </div>
        </Card>

        <Card>
          <h3 className="devui__h">Tabs</h3>
          <Tabs
            label="Class sections"
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'packs', label: 'Packs', count: 2 },
              { id: 'report', label: 'Report' },
              { id: 'questions', label: 'Questions', count: 4 },
            ]}
          />
          <p className="muted small" style={{ marginTop: 12 }}>
            Selected: {tab}
          </p>
        </Card>

        <Card>
          <h3 className="devui__h">Inputs</h3>
          <div className="stack">
            <Field label="Class name" help="Students see this name when they join.">
              <Input placeholder="Algebra 1 · Period 3" />
            </Field>
            <Field label="Your question">
              <TextArea rows={2} placeholder="Ask about this exercise..." />
            </Field>
          </div>
        </Card>

        <Card>
          <h3 className="devui__h">Work box</h3>
          <WorkBox label="Your work" value={work} onChange={setWork} minLines={5} />
        </Card>

        <Card>
          <h3 className="devui__h">Feedback</h3>
          <div className="stack">
            <div className="row">
              <TypingDots />
              <span className="muted small">Kalima is thinking</span>
            </div>
            <Progress value={0.42} label="Download" />
            <div className="row">
              <Button variant="secondary" onClick={() => setOpen(true)}>
                Open modal
              </Button>
              <Button variant="secondary" icon={Send} onClick={() => toast('Sent to your teacher')}>
                Show toast
              </Button>
            </div>
          </div>
        </Card>

        <Card>
          <h3 className="devui__h">Empty state</h3>
          <EmptyState
            icon={Inbox}
            title="No questions yet"
            text="When a student sends a question to you, it shows up here, grouped by exercise."
            action={<Button variant="secondary">Share the class code</Button>}
          />
        </Card>
      </div>

      <Modal open={open} title="Device panel" onClose={() => setOpen(false)}>
        <p className="muted">Modals close with Escape, the close button or a click outside.</p>
      </Modal>
    </main>
  );
}
