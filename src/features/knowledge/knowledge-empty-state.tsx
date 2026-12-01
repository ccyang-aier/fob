'use client';

import { useTranslation } from '@/lib/i18n';
import { knowledgeMessages } from './knowledge-empty-state.messages';
import { useRef, useState } from 'react';
import Image from 'next/image';
import { FileText, Lightning, MagnifyingGlass, Plus, Question } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { NavigationDialogPortal } from './navigation/navigation-dialog-portal';
import { DialogButton, ModalDialog } from './organization/ui';
import styles from './knowledge-empty-state.module.css';

export function KnowledgeEmptyState({ onCreate, signedIn = true }: { onCreate: () => void; signedIn?: boolean }) {
  const { t: knowledgeT } = useTranslation(knowledgeMessages);

  const [helpOpen, setHelpOpen] = useState(false);
  const learnButton = useRef<HTMLButtonElement>(null);
  function closeHelp() {
    setHelpOpen(false);
    learnButton.current?.focus();
  }

  return (
    <section className={styles.surface} aria-labelledby="knowledge-empty-title">
      <div className={styles.content}>
        <Image
          src="/illustrations/knowledge-empty.png"
          alt=""
          width={1706}
          height={922}
          className={styles.illustration}
          preload
        />
        <h1 id="knowledge-empty-title" className={styles.title}>
          {knowledgeT('startWithYourFirstIdea')}
        </h1>
        <p className={styles.description}>
          {knowledgeT('createAKnowledgeBaseForYourResourcesAnd')}
        </p>
        <div className={styles.actions}>
          <Button onClick={onCreate} className={styles.create}>
            <Plus size={16} aria-hidden />
            {knowledgeT(signedIn ? 'newKnowledgeBase' : 'signIn')}
          </Button>
          <Button
            ref={learnButton}
            variant="ghost"
            onClick={() => setHelpOpen(true)}
            className={styles.learn}
          >
            <Question size={16} aria-hidden />
            {knowledgeT('aboutKnowledgeBases')}
          </Button>
        </div>
        <div className={styles.benefits}>
          <div aria-hidden className={styles.divider}>
            <hr />
          </div>
          <ul className={styles.benefitList}>
            <li>
              <FileText size={16} aria-hidden />
              {knowledgeT('organizedResources')}
            </li>
            <li>
              <Lightning size={16} aria-hidden />
              {knowledgeT('ideasPreserved')}
            </li>
            <li>
              <MagnifyingGlass size={16} aria-hidden />
              {knowledgeT('alwaysEasyToFind')}
            </li>
          </ul>
        </div>
      </div>
      {helpOpen ? (
        <NavigationDialogPortal>
          <ModalDialog
            open
            title={knowledgeT('aboutKnowledgeBases')}
            description={knowledgeT('organizeDocumentsResourcesAndIdeasWithFoldersAnd')}
            onClose={closeHelp}
            footer={
              <>
                <DialogButton autoFocus onClick={closeHelp}>
                  {knowledgeT('gotIt')}
                </DialogButton>
                <DialogButton
                  variant="primary"
                  onClick={() => {
                    setHelpOpen(false);
                    onCreate();
                  }}
                >
                  {knowledgeT(signedIn ? 'newKnowledgeBase' : 'signIn')}
                </DialogButton>
              </>
            }
          >
            <dl className={styles.help}>
              <div>
                <dt>{knowledgeT('onlineKnowledgeBase')}</dt>
                <dd>{knowledgeT('onlineKnowledgeBaseDescription')}</dd>
              </div>
            </dl>
          </ModalDialog>
        </NavigationDialogPortal>
      ) : null}
    </section>
  );
}
