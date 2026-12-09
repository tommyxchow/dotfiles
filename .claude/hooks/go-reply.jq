# Prints "go" when the prompt is a bare `g` or `go`: any case, whitespace
# around it, and at most one trailing period. Anything else prints nothing.
.prompt
| strings
| gsub("^\\s+|\\s+$"; "")
| ascii_downcase
| select(test("^go?\\.?$"))
| "go"
