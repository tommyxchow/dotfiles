# Runs one install at a time. Two at once overwrite each other's copies, and
# the slower one stops partway. install.sh runs itself through this:
#   perl install-turn.pl <lock file> <seconds to wait> <command> [args]
# Exits with the command's own code, or 75 when the wait ran out.
#
# The turn is the system's lock on the open file, not the file itself, which
# stays there empty. The system drops the lock when this process ends, however
# it ends, so a crash leaves nothing to clean up. Killing only this process
# frees the turn while its install runs on. Perl, because macOS and Git
# for Windows both ship it and neither has the flock command.
use strict;
use warnings;
use Errno qw(EWOULDBLOCK);
use Fcntl qw(:flock);
use File::Basename qw(dirname);
use File::Path qw(make_path);

my ($file, $wait, @command) = @ARGV;
$| = 1;

# Perl closes this file in the command it starts, so nothing the install
# leaves running can hold the turn.
my $lock;
eval { make_path(dirname($file)) };
if (!open($lock, '>>', $file)) {
    print "  WARN  can't open $file ($!), so this install can't tell whether another one is running; it goes ahead\n";
} elsif (!take_turn()) {
    my $limit = $wait < 60 ? "$wait seconds" : int($wait / 60) . ' minutes';
    print "  WAIT  another install is running on this computer; this one starts when it ends, and waits up to $limit\n";
    # Stopping install.sh doesn't stop this process, which would then install
    # after the caller was told it had stopped. So it ends when its parent does.
    my $parent = getppid;
    my $deadline = time + $wait;
    until (take_turn()) {
        if (time >= $deadline) {
            print "  WARN  the other install is still running after $limit, so this one stopped and changed nothing; run it again once that one ends\n";
            exit 75;
        }
        select(undef, undef, undef, 0.2);
        exit 1 if getppid != $parent;
    }
    exit 1 if getppid != $parent;
    print "  OK    the other install ended, so this one is starting\n";
}

my $status = system { $command[0] } @command;
if ($status == -1) {
    print "  WARN  the install didn't start: $!\n";
    exit 1;
}
exit($status & 127 ? 128 + ($status & 127) : $status >> 8);

# True once this process has the turn. A disk that can't lock files counts as
# having it, since waiting there would never end.
sub take_turn {
    return 1 if flock($lock, LOCK_EX | LOCK_NB);
    return 0 if $! == EWOULDBLOCK;
    print "  WARN  can't lock $file ($!), so this install can't tell whether another one is running; it goes ahead\n";
    return 1;
}
