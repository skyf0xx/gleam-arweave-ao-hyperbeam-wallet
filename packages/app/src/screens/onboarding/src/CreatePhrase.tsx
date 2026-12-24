import { useEffect, useState } from "react";
import { usePlatform } from "../../../app-platform/context";
import { CheckPhrase } from "./CheckPhrase";
import type { NewPhrase } from "./new-phrase";
import type { PhraseCandidate } from "./phrase-candidates";
import { deriveStandardSeedKey as defaultDerive, type DeriveStandardSeedKey } from "./standard-seed-key";
import { WritePhrase } from "./WritePhrase";

/**
 * Creates a wallet from a new 24-word phrase: shows the words, then has
 * them entered back. The wallet handed on is derived from the entered
 * words, which proves the copy restores it. Leaving drops the phrase.
 */
export interface CreatePhraseProps {
  /** The confirmed phrase, when Back from the password step returns here. */
  initialPhrase?: NewPhrase;
  onBack: () => void;
  onConfirmed: (candidate: PhraseCandidate, phrase: NewPhrase) => void;
  derive?: DeriveStandardSeedKey;
}

export function CreatePhrase({ initialPhrase, onBack, onConfirmed, derive = defaultDerive }: CreatePhraseProps) {
  const [phrase, setPhrase] = useState<NewPhrase | null>(initialPhrase ?? null);
  const [checking, setChecking] = useState(initialPhrase !== undefined);

  // Both steps can show the whole phrase, and a screenshot of it is often
  // synced to a photo backup.
  const { secureScreen } = usePlatform();
  useEffect(() => secureScreen?.protect(), [secureScreen]);

  if (phrase && checking) {
    return (
      <CheckPhrase
        phrase={phrase}
        onBack={() => setChecking(false)}
        onConfirmed={(candidate) => onConfirmed(candidate, phrase)}
        derive={derive}
      />
    );
  }
  return <WritePhrase phrase={phrase} onCreated={setPhrase} onBack={onBack} onContinue={() => setChecking(true)} derive={derive} />;
}
