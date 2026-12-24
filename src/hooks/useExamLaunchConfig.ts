import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { safeParseJson } from "../utils";

export type BesExtraTimePercent = 0 | 25 | 50;

export interface ExamLaunchConfigState {
  randomizeQuestions: boolean;
  setRandomizeQuestions: Dispatch<SetStateAction<boolean>>;
  deferSolutions: boolean;
  setDeferSolutions: Dispatch<SetStateAction<boolean>>;
  autoReleaseSolutions: boolean;
  setAutoReleaseSolutions: Dispatch<SetStateAction<boolean>>;
  enforceMinSubmitTime: boolean;
  setEnforceMinSubmitTime: Dispatch<SetStateAction<boolean>>;
  besExtraTimePercent: BesExtraTimePercent;
  setBesExtraTimePercent: Dispatch<SetStateAction<BesExtraTimePercent>>;
  besReduceDistractors: boolean;
  setBesReduceDistractors: Dispatch<SetStateAction<boolean>>;
  besAutoOpenBar: boolean;
  setBesAutoOpenBar: Dispatch<SetStateAction<boolean>>;
  mixFilaAB: boolean;
  setMixFilaAB: Dispatch<SetStateAction<boolean>>;
  filaBExamJson: string;
  setFilaBExamJson: Dispatch<SetStateAction<string>>;
  filaBTitle: string;
  setFilaBTitle: Dispatch<SetStateAction<string>>;
  validatedFilaBForWorkload: unknown;
  generatingFilaB: boolean;
  setGeneratingFilaB: Dispatch<SetStateAction<boolean>>;
  allowQuestionReadAloud: boolean;
  setAllowQuestionReadAloud: Dispatch<SetStateAction<boolean>>;
  allowRecoveryPlan: boolean;
  setAllowRecoveryPlan: Dispatch<SetStateAction<boolean>>;
  disableAiOpenGrading: boolean;
  setDisableAiOpenGrading: Dispatch<SetStateAction<boolean>>;
  zeroPiiMode: boolean;
  setZeroPiiMode: Dispatch<SetStateAction<boolean>>;
  resetDualTrack: () => void;
}

/**
 * Encapsulates pre-launch pedagogical, anti-cheat, BES/DSA, dual-track (Fila A/B),
 * and Zero-PII session configuration state for TeacherDashboard.
 */
export function useExamLaunchConfig(): ExamLaunchConfigState {
  const [randomizeQuestions, setRandomizeQuestions] = useState<boolean>(true);
  const [deferSolutions, setDeferSolutions] = useState<boolean>(true);
  const [autoReleaseSolutions, setAutoReleaseSolutions] = useState<boolean>(true);
  const [enforceMinSubmitTime, setEnforceMinSubmitTime] = useState<boolean>(true);
  const [besExtraTimePercent, setBesExtraTimePercent] = useState<BesExtraTimePercent>(0);
  const [besReduceDistractors, setBesReduceDistractors] = useState<boolean>(false);
  const [besAutoOpenBar, setBesAutoOpenBar] = useState<boolean>(false);
  const [mixFilaAB, setMixFilaAB] = useState<boolean>(false);
  const [filaBExamJson, setFilaBExamJson] = useState<string>("");
  const [filaBTitle, setFilaBTitle] = useState<string>("");
  const validatedFilaBForWorkload = useMemo(
    () => (mixFilaAB && filaBExamJson.trim() ? safeParseJson(filaBExamJson) : null),
    [mixFilaAB, filaBExamJson]
  );
  const [generatingFilaB, setGeneratingFilaB] = useState<boolean>(false);
  const [allowQuestionReadAloud, setAllowQuestionReadAloud] = useState<boolean>(false);
  const [allowRecoveryPlan, setAllowRecoveryPlan] = useState<boolean>(false);
  const [disableAiOpenGrading, setDisableAiOpenGrading] = useState<boolean>(false);
  const [zeroPiiMode, setZeroPiiMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem("ea_teacher_zero_pii_pref") === "true";
    } catch {
      return false;
    }
  });

  const resetDualTrack = useCallback(() => {
    setMixFilaAB(false);
    setFilaBExamJson("");
    setFilaBTitle("");
  }, []);

  return {
    randomizeQuestions,
    setRandomizeQuestions,
    deferSolutions,
    setDeferSolutions,
    autoReleaseSolutions,
    setAutoReleaseSolutions,
    enforceMinSubmitTime,
    setEnforceMinSubmitTime,
    besExtraTimePercent,
    setBesExtraTimePercent,
    besReduceDistractors,
    setBesReduceDistractors,
    besAutoOpenBar,
    setBesAutoOpenBar,
    mixFilaAB,
    setMixFilaAB,
    filaBExamJson,
    setFilaBExamJson,
    filaBTitle,
    setFilaBTitle,
    validatedFilaBForWorkload,
    generatingFilaB,
    setGeneratingFilaB,
    allowQuestionReadAloud,
    setAllowQuestionReadAloud,
    allowRecoveryPlan,
    setAllowRecoveryPlan,
    disableAiOpenGrading,
    setDisableAiOpenGrading,
    zeroPiiMode,
    setZeroPiiMode,
    resetDualTrack,
  };
}
