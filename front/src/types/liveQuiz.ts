export type QuizStatus = "draft" | "waiting" | "active" | "finished" | "cancelled";
export type AdvanceMode = "first_to_answer" | "timed";

export interface QuizDiscipline {
  id: string;
  name: string;
}

export interface QuizOption {
  id: string;
  text: string;
  order_index: number;
  is_correct?: boolean; // só presente após reveal
}

export interface QuizQuestion {
  order: number;
  id: string;
  text: string;
  image: string | null;
  options: QuizOption[];
  explanation?: string | null;
}

export interface QuizParticipant {
  id: string;
  user_id: string; // UUID
  name: string;
  avatar_url: string | null;
  score: number;
  correct_count: number;
  speed_bonus_count: number;
  correct_time_sum: number;
  is_connected: boolean;
  is_removed: boolean;
  position: number;
}

export interface LiveQuizSummary {
  id: string;
  name: string;
  description: string;
  creator_name: string;
  question_count: number;
  participant_count: number;
  disciplines: QuizDiscipline[];
  time_per_question: number;
  advance_mode: AdvanceMode;
  advance_mode_display: string;
  status: QuizStatus;
  status_display: string;
  created_at: string;
  can_join: boolean;
  can_edit: boolean;
  is_creator?: boolean;
  join_code: string | null;
  max_participants: number;
  shuffle_questions: boolean;
  shuffle_options: boolean;
  show_partial_ranking: boolean;
  allow_late_join: boolean;
  pause_between_questions: boolean;
  creator_participates: boolean;
  winner_count: number;
}

export interface LiveQuizDetail extends LiveQuizSummary {
  current_question_index: number;
  current_question_data: QuizQuestion | null;
  seconds_remaining: number | null;
  question_ends_at: string | null;
  participants: QuizParticipant[];
  my_score: number;
  my_correct_count: number;
  my_speed_bonus_count: number;
  my_position: number | null;
  is_creator: boolean;
  started_at: string | null;
  ended_at: string | null;
  discipline_counts?: { id: string; question_count: number }[];
}

export interface RankingEntry {
  id: string;
  name: string;
  avatar_url: string | null;
  position: number;
  score: number;
  correct_count: number;
  wrong_count: number;
  speed_bonus_count: number;
  unanswered_count: number;
  correct_time_sum: number;
  avg_response_time: number | null;
}

export interface QuizRanking {
  quiz_name: string;
  status: QuizStatus;
  ranking: RankingEntry[];
}

// WebSocket events
export type WsEvent =
  | { event: "connected"; [key: string]: unknown }
  | { event: "participant_joined"; ranking: QuizParticipant[]; status: QuizStatus }
  | { event: "participant_connected"; user_id: string; ranking: QuizParticipant[] }
  | { event: "participant_disconnected"; user_id: string; ranking: QuizParticipant[] }
  | { event: "participant_removed"; user_id: string; reason: string; ranking: QuizParticipant[] }
  | { event: "quiz_started"; current_question_index: number; question: QuizQuestion; seconds_remaining: number; question_ends_at: string; ranking: QuizParticipant[] }
  | { event: "answer_received"; answered_count: number; total_participants: number; ranking: QuizParticipant[] }
  | { event: "question_closed"; question: QuizQuestion; ranking: QuizParticipant[]; answer_counts?: Record<string, number>; is_last: boolean; transition_seconds: number; next_question_index: number | null; pause_between_questions?: boolean }
  | { event: "next_question"; current_question_index: number; question: QuizQuestion; seconds_remaining: number; question_ends_at: string }
  | { event: "quiz_finished"; ranking: QuizParticipant[] }
  | { event: "quiz_cancelled" }
| { event: "quiz_restarted"; status: QuizStatus; ranking: QuizParticipant[] }
  | { event: "pong" };
