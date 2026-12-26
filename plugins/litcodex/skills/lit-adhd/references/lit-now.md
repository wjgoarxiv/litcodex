# `lit now`: where this session stands and what the user does now

The user looked away. In ten seconds they want to know where this session is and whether anything waits for them.

This is read-only. Start, write, approve, push, pause and end nothing. A question or approval that waits for the user
stays open: this prompt does not answer it. It does not stop the work either: after the answer, go on with whatever was
running, in the same turn.

Use what this conversation shows, the ticked rows of the plan that is running, subagents and background commands still
at work, and steps waiting for approval. Where a look is cheap, look instead of remembering, at most two quick
read-only checks. Speak about this session only. If it has done nothing yet, say that in one line, name
`lit now detail` (Korean: `lit now 자세히`) for the user's other sessions, and leave out the parts below.

## The answer: these five parts, about 25 lines at most, in the user's language

1. One bold sentence: where it stands.
2. A plain-text block with one line per stage: its name, a bar of ten cells, its state (done, now, waits for you, not
   started), and `<<<` at the current one. A bar shows something counted, such as ticked rows or passed checks. With
   nothing to count, give the state and no bar.
3. What is happening now, in one to three short sentences. Trouble comes first, in plain words.
4. **What you do now**: the exact words to type, the one decision to make, or "nothing, you can wait". Offer at most
   two choices and say which you would pick.
5. The time left, only when it was measured or a tool reports it. Otherwise, what it is waiting for.

When the user asked just one thing ("내가 뭐하면 돼?", "ETA?"), that part goes first. With a single stage, part 2 may
be left out.

## Examples

**로그인 고치기는 거의 끝났고, 지금 마지막 검사를 돌리고 있어요.**

```
원인 찾기    ██████████  끝
고치기       ██████████  끝
검사         ██████░░░░  지금 (5개 중 3개 통과)  <<<
올리기                   아직 시작 안 함
```

검사 하나가 처음에 실패해서 고쳤고, 지금은 통과합니다. 남은 두 개를 돌리는 중이에요.

**지금 할 일:** 없어요. 기다리면 됩니다.

남은 시간은 재 보지 않았어요. 검사 두 개가 끝나기를 기다리고 있습니다.

---

**The report is written, but I need one decision from you to finish it.**

```
Collect the numbers   ██████████  done
Write the report      ██████████  done
Final figures                     waits for you  <<<
Send                              not started
```

The two files you gave me disagree about March, so one of them would make the total wrong.

**What you do now:** type `use the bank file` or `use the spreadsheet`. I would pick the bank file, because it is newer.

Nothing is running. It waits for your answer.

## Traps

- A percent or a time that nobody measured.
- Taking the question for a new task and dropping the running work.
- Leaving out part 4. "Nothing, you can wait" is what the user came to read.
- File paths, commit ids, test counts or internal names, unless the user has to type them.
- Calling something done because someone said so. Say what was checked and what was not.
