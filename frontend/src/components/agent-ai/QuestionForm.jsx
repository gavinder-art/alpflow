import QuestionField from './QuestionField';
import { isQuestionVisible, resolveQuestion } from '../../config/agentBuilderQuestions';

export default function QuestionForm({ questions, answers, onChange, errors = {}, disabled = false }) {
  return (
    <>
      {(questions || [])
        .map(q => resolveQuestion(q, answers || {}))
        .filter(q => isQuestionVisible(q, answers))
        .map(q => (
          <QuestionField
            key={q.id}
            question={q}
            value={answers?.[q.id]}
            error={errors[q.id]}
            disabled={disabled}
            onChange={(v) => onChange({ ...answers, [q.id]: v })}
          />
        ))}
    </>
  );
}
