include "shell-words";

def flags: until(length == 0 or (.[0] | startswith("-") | not);
  .[if .[0] | IN("-R", "--repo") then 2 else 1 end:]);
def watches:
  select(command_name == "gh") | .[1:] | map(unquote)
  | select(any(.[]; IN("-h","--help")) | not)
  | flags | .[0] as $group | .[1:] | flags
  | select(($group == "run" and .[0] == "watch") or
      ($group == "pr" and .[0] == "checks" and any(.[]; IN("--watch","--watch=true","-w"))));
def interval:
  . as $words | [range(length) as $i | .[$i]
    | if IN("-i","--interval") then $words[$i+1]
      elif test("^(--interval=|-i.?)") then sub("^(--interval=|-i=?)";"")
      else empty end] | last // "0";

.tool_input.command | join_lines | strip_heredocs
| any(commands({cd:"",lost:false,env:[],vars:{}})[] | .w | watches;
      interval | test("^-?[0-9]+$") and (tonumber < 60))
