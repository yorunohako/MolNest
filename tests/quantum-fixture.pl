# In-memory substitute for the MS scripting API in the offline MCP test.
# The input, optimized structure and final trajectory frame intentionally differ.
sub Settings { return [@_] }
sub write_fixture {
    my ($path,$data)=@_;
    open(my $out, ">", $path) or die "$path: $!";
    print $out $data;
    close($out) or die $!;
}
my $scenario=$ENV{MN_SCENARIO};
my $docs=$ENV{MN_DOCUMENTS};

package Documents;
sub Import {
    my ($class,$file)=@_;
    die "missing input $file" unless -s $file;
    return bless {input=>$file,frame=>1}, 'Model';
}
sub New { return bless {name=>$_[1]}, 'Model' }

package Modules;
sub Forcite { return bless {module=>'Forcite'}, 'Task' }
sub CASTEP  { return bless {module=>'CASTEP'}, 'Task' }
sub DMol3   { return bless {module=>'DMol3'}, 'Task' }

package Task;
our $AUTOLOAD;
sub AUTOLOAD {
    my ($task)=@_;
    ($task->{method})=$AUTOLOAD=~/::(\w+)$/;
    return $task;
}
sub DESTROY {}
sub Run {
    my ($task,$doc,$settings)=@_;
    print 'CALL=', $task->{module}, '/', $task->{method}, "\n";
    print 'SETTINGS=', join('|',@$settings), "\n";
    my $noStructure=$task->{module} eq 'Forcite' && ($doc->{input}=~/\.xtd$/i || $task->{method} eq 'ConfinedShear');
    return bless {noStructure=>$noStructure}, 'Results';
}

package Results;
sub Structure {
    die "unexpected Structure" if $_[0]->{noStructure};
    return bless {frame=>9}, 'Model';
}
sub Trajectory { return bless {frame=>1,trajectory=>1}, 'Model' }
sub Report { return bless {}, 'Model' }
sub TotalEnergy { return -2 }
sub Converged { return undef if $scenario eq 'unknown'; return $scenario eq 'failed' ? 0 : 1 }
sub Converged1 { return 1 }
sub Converged2 { return Converged() }
sub Converged3 { return 1 }

package Model;
sub Name { return 'source' }
sub Trajectory { return $_[0] }
sub NumFrames { return 3 }
sub CurrentFrame : lvalue { $_[0]->{frame} }
sub CopyFrom { $_[0]->{frame}=$_[1]->{frame} }
sub PotentialEnergy { return -1 }
sub Export { main::write_fixture($_[1],'report') }
sub Save {
    my ($self)=@_;
    if ($self->{trajectory}) {
        main::write_fixture("$docs/source.xtd",'trajectory');
        main::write_fixture("$docs/source.trj",'frames') unless $scenario eq 'no-trj';
        main::write_fixture("$docs/reduced.xtd",'decoy');
        main::write_fixture("$docs/reduced.trj",'decoy');
    } elsif ($scenario ne 'no-structure') {
        main::write_fixture("$docs/$self->{name}",'<XSD><Atom3d Components="C" XYZ="'.$self->{frame}.',0,0"/></XSD>');
    }
}
package main;
