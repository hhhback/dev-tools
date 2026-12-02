"""텍스트 요약·분류 요청의 구성 예제. 외부 API 연결은 비활성화되어 있습니다."""


def ask(prompt: str) -> str:
    raise RuntimeError("공개 소스 예제에서는 외부 AI를 호출하지 않습니다.")


def summarize(text: str) -> str:
    """회의록 같은 긴 텍스트를 핵심 3줄로 요약."""
    prompt = (
        "아래 회의록을 한국어로 정리해줘. 다음 세 항목으로 나눠서 간단히:\n"
        "1) 결정사항  2) 할 일(담당자 있으면 함께)  3) 다음 회의/일정\n\n"
        f"[회의록]\n{text}"
    )
    return ask(prompt)


def classify(text: str) -> str:
    """고객 후기/문의를 긍정·부정·문의 세 가지로 분류."""
    prompt = (
        "아래는 줄마다 하나씩 적힌 고객 글이야. 각 줄을 "
        "'긍정 / 부정 / 문의' 중 하나로 분류해서 "
        "`원문 → 분류` 형태의 표로 정리해줘.\n\n"
        f"[고객 글]\n{text}"
    )
    return ask(prompt)


def read_file(path: str) -> str:
    with open(path, encoding="utf-8") as f:
        return f.read()


if __name__ == "__main__":
    print("=" * 50)
    print("① 회의록 요약")
    print("=" * 50)
    print(summarize(read_file("회의록.txt")))

    print("\n" + "=" * 50)
    print("② 고객 후기/문의 분류")
    print("=" * 50)
    print(classify(read_file("후기.txt")))
